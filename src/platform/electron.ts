import type { TacBridge, OpenedPayload } from "../../electron/bridge-types";
import type { ExternalItem, OpenedProject, Platform, PlatformUi, ProjectSaveRequest, ProjectSaveResult } from "./types";

/** Preload'ın sunduğu köprü; tarayıcıda yoktur. */
export function getBridge(): TacBridge | null {
  const b = (window as unknown as { tac?: TacBridge }).tac;
  return b && b.isElectron ? b : null;
}

const CHUNK = 8 * 1024 * 1024;

function toItem(p: OpenedPayload): ExternalItem {
  if (p.kind === "video") return { kind: "video", name: p.name, url: p.url };
  if (p.kind === "image") return { kind: "image", file: new File([p.bytes as BlobPart], p.name, { type: p.mime }) };
  return { kind: "project", file: new File([p.text], p.name, { type: "application/json" }), handle: p.path };
}

/** Masaüstü (Electron) uygulaması: yerel dosya diyalogları, yerinde kaydetme, diskten video akıtma, userData tercihleri. */
export function createElectronPlatform(bridge: TacBridge, ui: PlatformUi): Platform {
  const prefs: Record<string, string> = { ...bridge.prefs.all };   // contextBridge nesneleri değiştirilemez: yerel kopya
  let itemCb: ((it: ExternalItem) => void) | null = null;
  let menuCb: ((c: string) => void) | null = null;
  const backlog: ExternalItem[] = [];
  bridge.onOpen((p) => { const it = toItem(p); if (itemCb) itemCb(it); else backlog.push(it); });
  bridge.onMenu((c) => menuCb?.(c));

  return {
    present: {
      async enter() { const r = await bridge.present.enter(); return { second: !!r.second }; },
      async exit() { await bridge.present.exit(); },
    },
    kind: "electron",
    canSaveInPlace: true,
    async saveProject(req: ProjectSaveRequest): Promise<ProjectSaveResult | null> {
      const path = !req.asNew && typeof req.handle === "string" ? req.handle : null;
      const r = await bridge.project.save({ text: req.data, suggestedName: req.suggestedName, path });
      return r ? { name: r.name, handle: r.path } : null;
    },
    async openProject(): Promise<OpenedProject | null> {
      const p = await bridge.project.open();
      if (!p || p.kind !== "project") return null;
      return { file: new File([p.text], p.name, { type: "application/json" }), handle: p.path };
    },
    async deliverFile(filename, data) {
      const blob = data instanceof Blob ? data : new Blob([data], { type: "application/json" });
      const t = await bridge.exportFile.begin(filename);
      if (!t) { ui.toast("Kaydetme iptal edildi"); return; }
      try {
        for (let off = 0; off < blob.size; off += CHUNK) await bridge.exportFile.chunk(t.id, new Uint8Array(await blob.slice(off, off + CHUNK).arrayBuffer()));
        const r = await bridge.exportFile.end(t.id);
        ui.toast("Kaydedildi: " + r.path);
      } catch (e) { await bridge.exportFile.abort(t.id).catch(() => {}); ui.toast("Dosya yazılamadı: " + (e as Error).message); throw e; }
    },
    onLaunchFile() { /* çift tıklamayla gelen dosyalar onOpenItem üzerinden iletilir */ },
    onOpenItem(cb) { itemCb = cb; backlog.splice(0).forEach(cb); bridge.ready(); },
    onMenuCommand(cb) { menuCb = cb; },
    async openMedia() { const p = await bridge.media.open(); return p ? toItem(p) : null; },
    async itemFromDrop(f) { const p = await bridge.media.fromDrop(f); return p ? toItem(p) : null; },
    setUnsavedGuard(hasUnsaved) {
      // Ana süreç "will-prevent-unload" ile yerel soru penceresini gösterir.
      window.addEventListener("beforeunload", (e) => { if (hasUnsaved()) { e.preventDefault(); e.returnValue = ""; } });
    },
    enableOffline() { /* paket yerel dosyalardan çalışır; service worker gerekmez */ },
    prefs: {
      get(k) { return Object.prototype.hasOwnProperty.call(prefs, k) ? prefs[k] : null; },
      set(k, v) { prefs[k] = v; bridge.prefs.set(k, v); },
    },
  };
}
