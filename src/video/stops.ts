import { S, setObjects } from "../core/state";
import { FPS, MAX_W, TOL } from "../core/constants";
import { setUnitFromWidth } from "../core/units";
import { fitCanvas } from "../core/canvas";
import { finishArea } from "../core/model";
import { computeMask } from "../render/mask";
import { renderAll } from "../render/overlay";
import { hintText, setTool } from "../tools/toolbar";
import { $, el, field } from "../ui/dom";
import { placeAll, setDock } from "../ui/docks";
import { syncTeams } from "../ui/panel";
import { toast } from "../ui/toast";
import { clearCalib, loadCalib } from "../core/calib";
import { markDirty, updateProjName } from "../export/project-io";
import { captureFrame, fmtT, seekTo, video } from "./element";
import { previewStop, stopEngine } from "./engine";
import { resetTimelineZoom, updateTimeline } from "./timeline";
import { replaceState } from "../code/store";
import { replaceClips } from "../clips/store";
import type { Obj, Stop } from "../core/types";
import type { ProjectFile } from "../export/project-format";

export function makeStop(t: number, frame: HTMLCanvasElement, extra: Partial<Stop> = {}): Stop {
  S.img = frame; computeMask();
  return { id: S.stopSeq++, t, hold: 5, anim: true, objects: [], frame, mask: S.maskCanvas, maskPv: S.maskPreview, ...extra } as Stop;
}
export function recomputeStopMasks() {
  S.stops.forEach((s) => { S.img = s.frame; computeMask(); s.mask = S.maskCanvas; s.maskPv = S.maskPreview; });
  if (S.activeStop) { S.img = S.activeStop.frame; S.maskCanvas = S.activeStop.mask; S.maskPreview = S.activeStop.maskPv; }
  else { S.img = video; S.maskCanvas = null; S.maskPreview = null; }
}

// ---- video yükleme / çıkış ----
/** Video kaynağı: tarayıcıda File (blob URL), masaüstünde diskten akıtılan URL. */
export type VideoSource = File | { name: string; url: string };
export function loadVideo(f: VideoSource) {
  stopEngine();
  if (video.src) URL.revokeObjectURL(video.src);
  if (f instanceof File) { video.src = URL.createObjectURL(f); S.videoFile = f; S.videoUrl = null; }
  else { const url = f.url; video.src = url; S.videoFile = { arrayBuffer: () => fetch(url).then((r) => r.arrayBuffer()) }; S.videoUrl = url; }
  S.videoName = f.name;
  video.onloadedmetadata = async () => {
    const sc = Math.min(1, MAX_W / video.videoWidth);
    const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);   // H.264 çift piksel boyutu ister
    S.cv.width = even(video.videoWidth * sc); S.cv.height = even(video.videoHeight * sc);
    setUnitFromWidth(S.cv.width);
    fitCanvas();
    S.videoMode = true; document.body.classList.add("vmode");
    S.img = video; S.imgData = null; S.isSample = false; S.maskCanvas = null; S.maskPreview = null;
    $("badge").hidden = true; $("dockBottom").hidden = false; setDock("dockBottom", true);
    S.stops = []; S.activeStop = null; S.rangeObjs = []; setObjects([]); S.undoStack = []; S.redoStack = []; S.selIds = new Set(); S.draftArea = null; S.linkStart = null;
    replaceState(null); replaceClips(null);
    if (!S.pendingVideoProject) { S.projHandle = null; S.projFile = ""; S.dirty = false; updateProjName(); }
    await seekTo(0); resetTimelineZoom();
    let restored = false;
    clearCalib();
    if (S.pendingVideoProject) { const d = S.pendingVideoProject as ProjectFile; S.pendingVideoProject = null; await restoreStops(d); loadCalib(d.calib); replaceState(d.code || null); replaceClips((d as { clips?: unknown }).clips); restored = true; }
    setTool(S.tool); renderAll(); updateTimeline(); buildStopBox(); placeAll();
    toast(restored ? `Proje duraklarıyla açıldı (${S.stops.length} durak)` : "Video yüklendi. Çizmek istediğin karede dur ve çizmeye başla");
  };
  video.onerror = () => toast("Video açılamadı. MP4 ya da WebM dosyası dene");
}
export function leaveVideoMode() {
  stopEngine(); exitStop(); S.videoMode = false; S.stops = []; S.activeStop = null; S.rangeObjs = []; setObjects([]); video.pause(); clearCalib();
  document.body.classList.remove("vmode"); $("dockBottom").hidden = true; buildStopBox(); updateTimeline();
}
export async function restoreStops(d: ProjectFile) {
  S.stops = []; S.activeStop = null; S.rangeObjs = ((d as { range?: Obj[] }).range || []).map((o) => ({ ...o }));
  for (const s of (d as { stops?: { t: number; hold?: number; anim?: boolean; objects?: Obj[] }[] }).stops || []) {
    await seekTo(s.t);
    S.stops.push(makeStop(s.t, captureFrame(), { hold: s.hold != null ? s.hold : 5, anim: s.anim !== false, objects: s.objects || [] }));
  }
  S.teams = d.teams || S.teams; syncTeams();
  const maxId = [...S.stops.map((s) => s.objects), S.rangeObjs].reduce((m, list) => list.reduce((mm, o) => Math.max(mm, o.id + 1), m), 1);
  S.seq = Math.max(S.seq, d.seq || 1, maxId);
  S.img = video; S.maskCanvas = null; S.maskPreview = null; S.activeStop = null; setObjects(S.rangeObjs);
  await seekTo(0);
}

// ---- duraklar ----
export function commitStop() { if (S.activeStop) S.activeStop.objects = S.objects; }
export function enterStop(s: Stop) {
  stopEngine(); if (S.draftArea != null) finishArea(); commitStop();
  S.activeStop = s; video.pause();
  if (Math.abs(video.currentTime - s.t) > 1e-3) video.currentTime = s.t;
  S.img = s.frame; S.maskCanvas = s.mask; S.maskPreview = s.maskPv;
  setObjects(s.objects); S.undoStack = []; S.redoStack = []; S.selIds = new Set(); S.draftArea = null; S.linkStart = null;
  $("hint").textContent = hintText(S.tool);
  renderAll(); updateTimeline(); buildStopBox();
}
export function exitStop() {
  if (!S.activeStop) return;
  if (S.draftArea != null) finishArea(); commitStop();
  S.activeStop = null; setObjects(S.rangeObjs); S.img = video; S.maskCanvas = null; S.maskPreview = null;
  S.undoStack = []; S.redoStack = []; S.selIds = new Set(); S.draftArea = null; S.linkStart = null;
  $("hint").textContent = hintText(S.tool);
  buildStopBox();
}
export function addStop(): Stop | null {
  if (!S.videoMode || !video.duration) return null;
  stopEngine(); video.pause();
  const t = video.currentTime;
  const ex = S.stops.find((x) => Math.abs(x.t - t) < TOL);
  if (ex) { if (ex !== S.activeStop) enterStop(ex); return ex; }
  exitStop();
  const s = makeStop(t, captureFrame());
  S.stops.push(s); S.stops.sort((a, b) => a.t - b.t); markDirty();
  enterStop(s); toast(`${fmtT(t)} karesinde durak oluşturuldu`);
  return s;
}
export function deleteStop(s: Stop) {
  stopEngine();
  if (S.activeStop === s) { S.activeStop = null; setObjects(S.rangeObjs); S.img = video; S.maskCanvas = null; S.maskPreview = null; S.selIds = new Set(); S.undoStack = []; S.redoStack = []; }
  S.stops = S.stops.filter((x) => x !== s); markDirty();
  $("hint").textContent = hintText(S.tool);
  renderAll(); updateTimeline(); buildStopBox(); toast("Durak silindi");
}
export async function seekUser(t: number) {
  stopEngine(); t = Math.max(0, Math.min(video.duration || 0, t));
  const hit = S.stops.find((x) => Math.abs(x.t - t) < TOL);
  if (hit) { enterStop(hit); return; }
  exitStop(); await seekTo(t); renderAll(); updateTimeline();
}
export const stepFrame = (n: number) => seekUser((S.activeStop ? S.activeStop.t : video.currentTime) + n / FPS);

export function buildStopBox() {
  const box = $("stopBox"); box.hidden = !S.videoMode; if (!S.videoMode) return; box.textContent = "";
  if (!S.activeStop) {
    box.append(el("h2", { text: "Durak" }), el("p", { class: "muted", text: "Videoyu çizim yapmak istediğin karede durdur ve bir araçla çizmeye başla, o kare otomatik olarak durak olur. Alttaki + Durak düğmesiyle de ekleyebilirsin." }));
    return;
  }
  const s = S.activeStop;
  box.append(el("h2", {}, [document.createTextNode("Durak"), el("small", { text: fmtT(s.t) })]));
  const out = el("output", { text: s.hold + " sn" });
  const r = el("input", { type: "range", min: "1.5", max: "15", step: "0.5", id: "holdRange" }); r.value = String(s.hold);
  r.addEventListener("input", (e) => { s.hold = +(e.target as HTMLInputElement).value; out.textContent = s.hold + " sn"; markDirty(); });
  r.addEventListener("change", () => updateTimeline());
  box.append(field("Donma süresi", r, out));
  const c = el("input", { type: "checkbox", id: "animChk" }); c.checked = s.anim;
  c.addEventListener("change", (e) => { s.anim = (e.target as HTMLInputElement).checked; markDirty(); });
  box.append(el("label", { class: "tog", for: "animChk" }, [document.createTextNode("Çizimler animasyonla belirsin"), c]));
  box.append(el("div", { class: "acts2" }, [
    el("button", { type: "button", text: "Durağı önizle", onclick: () => previewStop(s) }),
    el("button", { type: "button", class: "del", text: "Durağı sil", onclick: () => deleteStop(s) }),
  ]));
}
