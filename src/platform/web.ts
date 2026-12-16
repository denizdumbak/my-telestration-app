import type { OpenedProject, Platform, PlatformUi, ProjectSaveRequest, ProjectSaveResult } from "./types";

/* File System Access API tipleri (lib.dom'da henüz yok) */
interface FSHandle { name: string; createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }>; getFile(): Promise<File> }
type W = Window & {
  showSaveFilePicker?(o: unknown): Promise<FSHandle>;
  showOpenFilePicker?(o: unknown): Promise<FSHandle[]>;
  claude?: { use?(name: string): Promise<{ save(o: { filename: string; data: Blob | string }): Promise<void> }> };
  launchQueue?: { setConsumer(cb: (p: { files?: FSHandle[] }) => void): void };
};
const FS_TYPES = [{ description: "Taktik Alan Çizici projesi", accept: { "application/json": [".json", ".tac"] } }];

/** Tarayıcı / PWA / artifact görüntüleyici uygulaması. */
export function createWebPlatform(ui: PlatformUi): Platform {
  const w = window as W;
  const inViewer = !!(w.claude && w.claude.use);
  const canFS = !inViewer && "showSaveFilePicker" in window && "showOpenFilePicker" in window;
  let downloads: Awaited<ReturnType<NonNullable<NonNullable<W["claude"]>["use"]>>> | null = null;
  if (inViewer) (async () => { try { downloads = await w.claude!.use!("downloads"); } catch (_) { downloads = null; } })();

  function plainDownload(filename: string, data: Blob | string) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    ui.toast("İndirildi: " + filename);
  }
  function pickJsonViaInput(): Promise<File | null> {
    return new Promise((res) => {
      const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".json,.tac,application/json";
      inp.addEventListener("change", () => res(inp.files && inp.files[0] ? inp.files[0] : null));
      inp.addEventListener("cancel", () => res(null));
      inp.click();
    });
  }

  const kb = (navigator as unknown as { keyboard?: { lock?(k: string[]): Promise<void>; unlock?(): void } }).keyboard;
  return {
    present: {
      async enter() {
        try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen(); void kb?.lock?.(["Escape"])?.catch(() => {}); } catch (_) { /* tam ekran reddedilirse pencerede sunulur */ }
        return { second: false };
      },
      async exit() { try { kb?.unlock?.(); if (document.fullscreenElement) await document.exitFullscreen(); } catch (_) { /* yok say */ } },
    },
    kind: inViewer ? "viewer" : "web",
    canSaveInPlace: canFS,
    async saveProject(req: ProjectSaveRequest): Promise<ProjectSaveResult | null> {
      if (!canFS) { await this.deliverFile(req.suggestedName, req.data); return { name: req.suggestedName, handle: null }; }
      try {
        let h = req.handle as FSHandle | null;
        if (!h || req.asNew) h = await w.showSaveFilePicker!({ suggestedName: req.suggestedName, types: FS_TYPES });
        const wr = await h.createWritable(); await wr.write(req.data); await wr.close();
        return { name: h.name, handle: h };
      } catch (err) {
        if (err && (err as Error).name === "AbortError") return null;
        throw err;
      }
    },
    async openProject(): Promise<OpenedProject | null> {
      if (!canFS) { const f = await pickJsonViaInput(); return f ? { file: f, handle: null } : null; }
      try { const [h] = await w.showOpenFilePicker!({ types: FS_TYPES }); return { file: await h.getFile(), handle: h }; }
      catch (err) { if (err && (err as Error).name === "AbortError") return null; throw err; }
    },
    async deliverFile(filename, data, previewBlob) {
      if (!inViewer) { plainDownload(filename, data); return; }       // bilgisayarda açılan dosya
      if (downloads) {
        try { await downloads.save({ filename, data }); ui.toast("Kaydedildi: " + filename); return; }
        catch (err) {
          const code = err && (err as { code?: string }).code;
          if (code === "declined") { ui.toast("İndirme iptal edildi"); return; }
          if (code === "rate_limited") { ui.toast("Bir indirme penceresi zaten açık"); return; }
        }
      }
      if (previewBlob) ui.showImagePreview(previewBlob);
      else ui.toast("Bu görünümde dosya kaydedilemiyor");
    },
    onLaunchFile(cb) {
      if (w.launchQueue) w.launchQueue.setConsumer(async (p) => { if (p.files && p.files.length) { const h = p.files[0]; cb(await h.getFile(), h); } });
    },
    setUnsavedGuard(hasUnsaved) {
      if (inViewer) return;
      window.addEventListener("beforeunload", (e) => { if (hasUnsaved()) { e.preventDefault(); e.returnValue = ""; } });
    },
    enableOffline() {
      if (!inViewer && "serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
    },
    prefs: {
      get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
      set(k, v) { try { localStorage.setItem(k, v); } catch (_) { /* depolama kapalı */ } },
    },
  };
}
