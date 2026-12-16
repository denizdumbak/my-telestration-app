import "./styles/main.css";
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
import { initLoader, sampleImage, setImage } from "./ui/loader";
import { $ } from "./ui/dom";
import { toast } from "./ui/toast";
import { exportPng } from "./export/png";
import { markDirty, openProject, openProjectDialog, saveProject } from "./export/project-io";
import { initTimeline } from "./video/timeline";
import { setPlatform, platform } from "./platform";
import { createWebPlatform } from "./platform/web";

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
  setPlatform(createWebPlatform({
    toast,
    showImagePreview(blob) { ($("modalImg") as HTMLImageElement).src = URL.createObjectURL(blob); $("modal").hidden = false; },
  }));
  platform.setUnsavedGuard(() => S.dirty && (S.objects.length > 0 || S.stops.length > 0));

  // üst menü düğmeleri
  $("expC").addEventListener("click", () => void exportPng(true));
  $("expT").addEventListener("click", () => void exportPng(false));
  $("saveProj").addEventListener("click", () => void saveProject(false));
  $("openProjBtn").addEventListener("click", () => void openProjectDialog());
  $("undo").addEventListener("click", undo);
  $("redo").addEventListener("click", redo);
  $("modalClose").addEventListener("click", () => ($("modal").hidden = true));

  initPanel(); initPointer(); initKeyboard(); initLoader(); initTimeline(); initDocks();
  window.addEventListener("resize", () => { fitCanvas(); render(); });

  buildTools(); syncTeams();
  setImage(sampleImage(), null, true);
  sampleScene();
  setTool("select");
  S.dirty = false;
  platform.onLaunchFile((f, h) => openProject(f, h));
  platform.enableOffline();
  if (document.fonts) {
    void Promise.all(FONTS.map((f) => document.fonts.load(`600 40px "${f}"`).catch(() => {}))).then(() => render());
    void document.fonts.ready.then(() => { render(); placeAll(); });
  }
  // test ve hata ayıklama için küçük, salt okunur bir tanılama kancası
  (window as unknown as { __tac?: unknown }).__tac = { state: S, setObjects, markDirty };
}
boot();
