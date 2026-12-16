import "./styles/main.css";
import "./styles/layout.css";
import "./styles/code.css";
import { S, setObjects } from "./core/state";
import { SAMPLE_PLAYERS } from "./core/constants";
import { fitCanvas } from "./core/canvas";
import { ringR } from "./core/geometry";
import { add } from "./core/model";
import { redo, undo } from "./core/history";
import { FONTS } from "./core/constants";
import { render } from "./render/overlay";
import { buildTools, setTool } from "./tools/toolbar";
import { initPointer } from "./tools/pointer";
import { initKeyboard } from "./tools/keyboard";
import { initPanel, syncTeams } from "./ui/panel";
import { initDocks, placeAll } from "./ui/docks";
import { initLayout, toggleFocus, togglePanel } from "./ui/layout";
import { openMenu } from "./ui/menu";
import { exportVideo } from "./video/export-webcodecs";
import { video } from "./video/element";
import { initLoader, openExternal, openMediaDialog, sampleImage, setImage } from "./ui/loader";
import { $ } from "./ui/dom";
import { toast } from "./ui/toast";
import { exportPng } from "./export/png";
import { markDirty, openProject, openProjectDialog, projectData, saveProject } from "./export/project-io";
import { initTimeline } from "./video/timeline";
import { initCodePanel } from "./code/panel";
import { initEventRows } from "./code/rows";
import { initClipsPanel } from "./clips/panel";
import { initPresent, P as presentState, tmpCount } from "./present/present";
import { K, emitClips } from "./clips/store";
import { C, emitCode } from "./code/store";
import { initDrawKind } from "./video/draw-kind";
import { frameMaskStats } from "./render/frame-mask";
import { setPlatform, platform } from "./platform";
import { createWebPlatform } from "./platform/web";
import { createElectronPlatform, getBridge } from "./platform/electron";
import { duplicate } from "./core/model";
import { drawPlayFrame } from "./video/engine";
import { calAt, commitKey, toImage, toPitch } from "./core/calib";
import { templatePoints } from "./core/pitch";
import { measureAngle, measureArea, measureDist } from "./render/measure";

function sampleScene() {
  const P = SAMPLE_PLAYERS;
  add("area", { pts: [P[0], P[1], P[2], P[3], P[4]].map((p) => [...p]), color: "#0F3D4A", op: 0.5 });
  const rings = P.slice(0, 5).map((p) => add("ring", { x: p[0], y: p[1], style: "dolgulu", color: "@B" }));
  add("link", { from: rings[1].id, to: rings[2].id }, 1); add("link", { from: rings[2].id, to: rings[3].id }, 1);
  add("ring", { x: P[5][0], y: P[5][1], style: "ikiton", color: "@A" });
  add("arrow", { a: [P[5][0] + 30, P[5][1] - 10], b: [1040, 470], c: [760, 420], dashed: true });
  add("arrow", { a: [P[7][0] + 20, P[7][1]], b: [820, 260], c: [720, 280], curved: false, dashed: false });
  const [rx, ry] = ringR(rings[1]);
  add("label", { anchor: rings[1].id, dx: rx * 0.35, dy: -ry * 3.2, x: 0, y: 0, text: "(8) Orta saha" });
  add("label", { anchor: null, x: 610, y: 780, dx: 0, dy: 0, style: "box", text: "DM", size: 20 });
}

function boot() {
  S.cv = $("cv") as HTMLCanvasElement; S.ctx = S.cv.getContext("2d")!;
  const pui = {
    toast,
    showImagePreview(blob: Blob) { ($("modalImg") as HTMLImageElement).src = URL.createObjectURL(blob); $("modal").hidden = false; },
  };
  const bridge = getBridge();
  setPlatform(bridge ? createElectronPlatform(bridge, pui) : createWebPlatform(pui));
  platform.setUnsavedGuard(() => S.dirty && (S.objects.length > 0 || S.stops.length > 0));

  // üst çubuk ve odak modu menüsü: tüm eylemler data-act ile tek yerden bağlanır
  const ACTS: Record<string, () => void> = {
    expC: () => void exportPng(true), expT: () => void exportPng(false),
    saveProj: () => void saveProject(false), openProj: () => void openProjectDialog(),
    undo, redo, focus: toggleFocus, togRight: () => void togglePanel("right"), togTl: () => void togglePanel("tl"),
  };
  document.querySelectorAll<HTMLElement>("[data-act]").forEach((b) => b.addEventListener("click", () => ACTS[b.dataset.act!]?.()));
  $("fileMenuBtn").addEventListener("click", (e) => openMenu(e.currentTarget as HTMLElement, [
    { label: "Görüntü / video aç…", act: () => void openMediaDialog() },
    { label: "Proje aç…", key: "Ctrl+O", act: ACTS.openProj },
    { sep: true },
    { label: "Projeyi kaydet", key: "Ctrl+S", act: ACTS.saveProj },
    { label: "Farklı kaydet…", key: "Ctrl+Shift+S", act: () => void saveProject(true) },
  ]));
  $("exportMenuBtn").addEventListener("click", (e) => openMenu(e.currentTarget as HTMLElement, [
    { label: "PNG indir (görüntüyle birleşik)", act: ACTS.expC },
    { label: "Şeffaf PNG", act: ACTS.expT },
    { sep: true },
    { label: "Video (MP4) dışa aktar", disabled: !S.videoMode, act: () => void exportVideo() },
  ]));
  $("modalClose").addEventListener("click", () => ($("modal").hidden = true));

  initPanel(); initPointer(); initKeyboard(); initLoader(); initTimeline(); initDrawKind(); initCodePanel(); initEventRows(); initClipsPanel(); initPresent(); initDocks(); initLayout();
  window.addEventListener("resize", () => { fitCanvas(); render(); });

  buildTools(); syncTeams();
  setImage(sampleImage(), null, true);
  sampleScene();
  setTool("select");
  S.dirty = false;
  platform.onLaunchFile((f, h) => openProject(f, h));
  // masaüstü: yerel menü komutları ve dışarıdan gelen dosyalar
  const CMDS: Record<string, () => void> = {
    ...ACTS, openMedia: () => void openMediaDialog(), saveAs: () => void saveProject(true), exportVideo: () => void (S.videoMode && exportVideo()),
    duplicate, togToolbar: () => void togglePanel("toolbar"),
  };
  platform.onMenuCommand?.((cmd) => CMDS[cmd]?.());
  platform.onOpenItem?.(openExternal);
  platform.enableOffline();
  if (document.fonts) {
    void Promise.all(FONTS.map((f) => document.fonts.load(`600 40px "${f}"`).catch(() => {}))).then(() => render());
    void document.fonts.ready.then(() => { render(); placeAll(); });
  }
  // test ve hata ayıklama için küçük, salt okunur bir tanılama kancası
  (window as unknown as { __tac?: unknown }).__tac = { state: S, code: C, clips: K, emitClips, emitCode, present: presentState, tmpCount, projectData, setObjects, markDirty, video, frameMaskStats, openProject, drawPlayFrame, geo: { ringR, calAt, commitKey, toImage, toPitch, templatePoints }, measure: { measureDist, measureAngle, measureArea } };
}
boot();
