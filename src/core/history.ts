import { S, setObjects } from "./state";
import { markDirty } from "../export/project-io";
import { byId } from "./model";
import { syncTeams } from "../ui/panel";
import { renderAll } from "../render/overlay";
import { bumpCalib } from "./calib";
import { video } from "../video/element";
import { buildStopBox } from "../video/stops";
import { updateTimeline } from "../video/timeline";
import type { Obj, Stop } from "./types";

/** Video modunda geri alma, durak yapısını da içerir: aralık çizimleri, her durağın çizimleri ve aktif durak.
 *  Böylece durak ↔ aralık dönüşümü (çizim bir listeden ötekine taşınır, durak oluşabilir) tek adımda geri alınır. */
interface VideoPart { range: Obj[]; stops: { id: number; objects: Obj[] }[]; active: number | null }
export const snapshot = () => {
  const v: VideoPart | undefined = S.videoMode ? { range: S.rangeObjs, stops: S.stops.map((s) => ({ id: s.id, objects: s.objects })), active: S.activeStop ? S.activeStop.id : null } : undefined;
  return JSON.stringify({ objects: S.objects, teams: S.teams, calib: S.calib, v });
};
export function snap() { markDirty(); S.undoStack.push(snapshot()); if (S.undoStack.length > 120) S.undoStack.shift(); S.redoStack = []; updateButtons(); }
/** Geri alma ile silinen duraklar (kare görüntüleri burada beklemede kalır): yinele durağı geri getirebilsin. */
const stash = new Map<number, Stop>();
export function resetUndoStash() { stash.clear(); }

function restoreVideo(v: VideoPart, objects: Obj[]) {
  const all = new Map<number, Stop>([...stash, ...S.stops.map((s) => [s.id, s] as [number, Stop])]);
  const keep = new Set(v.stops.map((x) => x.id));
  S.stops.forEach((s) => { if (!keep.has(s.id)) stash.set(s.id, s); });
  S.stops = v.stops.map((x) => { const s = all.get(x.id)!; s.objects = x.objects; return s; }).filter(Boolean).sort((a, b) => a.t - b.t);
  S.rangeObjs = v.range;
  const act = v.active != null ? all.get(v.active) || null : null;
  if (act) {
    act.objects = objects; S.activeStop = act; S.img = act.frame; S.maskCanvas = act.mask; S.maskPreview = act.maskPv;
    if (Math.abs(video.currentTime - act.t) > 1e-3) video.currentTime = act.t;
    setObjects(objects);
  } else {
    S.activeStop = null; S.img = video; S.maskCanvas = null; S.maskPreview = null; setObjects(objects);
  }
  buildStopBox(); updateTimeline();
}
function restore(s: string) {
  const o = JSON.parse(s);
  if (o.v && S.videoMode) restoreVideo(o.v as VideoPart, o.objects); else setObjects(o.objects);
  S.teams = o.teams;
  S.calib = o.calib || null; S.calibDraft = null; bumpCalib();
  S.selIds = new Set([...S.selIds].filter((id) => byId(id))); S.selV = -1; S.draftArea = null; S.linkStart = null;
  syncTeams(); renderAll();
}
export function undo() { const s = S.undoStack.pop(); if (!s) return; S.redoStack.push(snapshot()); restore(s); }
export function redo() { const s = S.redoStack.pop(); if (!s) return; S.undoStack.push(snapshot()); restore(s); }
export function updateButtons() {
  document.querySelectorAll<HTMLButtonElement>("[data-act=undo]").forEach((b) => (b.disabled = !S.undoStack.length));
  document.querySelectorAll<HTMLButtonElement>("[data-act=redo]").forEach((b) => (b.disabled = !S.redoStack.length));
}
