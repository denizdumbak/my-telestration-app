// Çizim türü: durak çizimi (videoyu dondurur) ↔ aralık çizimi (oynarken ekranda kalır). Birbirine bağlı çizimler (halka, bağlantı, etiket) birlikte taşınır.
import { S, setObjects } from "../core/state";
import { byId, selected } from "../core/model";
import { DEFAULT_LEN } from "../core/range";
import { renderAll } from "../render/overlay";
import { toast } from "../ui/toast";
import type { Obj } from "../core/types";
import { video } from "./element";
import { stopEngine } from "./engine";
import { addStop, buildStopBox, exitStop } from "./stops";
import { updateTimeline } from "./timeline";
import { markDirty } from "../export/project-io";
import { snapshot, updateButtons } from "../core/history";

/** Dönüşüm geri alınabilsin: durak/aralık yapısını içeren anlık görüntü, dönüşümden önce alınır; dönüşüm sırasında temizlenen geri alma yığını korunur. */
function undoable(fn: () => boolean) {
  const pre = snapshot(), keep = S.undoStack.slice();
  if (!fn()) return;
  S.undoStack = [...keep, pre]; S.redoStack = []; updateButtons();
}

/** Seçimle bağlı olan tüm çizimler: bir halkayla birlikte ona bağlı bağlantılar/etiketler, bağlantının öbür ucundaki halka. */
export function closureOf(list: Obj[]): Obj[] {
  const ids = new Set(list.map((o) => o.id));
  for (let changed = true; changed;) {
    changed = false;
    for (const o of S.objects) {
      if (ids.has(o.id)) continue;
      const refs = o.type === "link" ? [o.from, o.to] : o.type === "label" ? [o.anchor] : [];
      if (refs.some((r) => typeof r === "number" && ids.has(r))) { ids.add(o.id); changed = true; }
    }
    for (const o of S.objects) {
      if (!ids.has(o.id)) continue;
      const refs = o.type === "link" ? [o.from, o.to] : o.type === "label" ? [o.anchor] : [];
      for (const r of refs) if (typeof r === "number" && byId(r) && !ids.has(r)) { ids.add(r); changed = true; }
    }
  }
  return S.objects.filter((o) => ids.has(o.id));
}

/** Durak çizimini aralık çizimi yapar: durağın anından başlayıp donma süresi (en az 4 sn) kadar sürer. */
export function toRange() { undoable(toRangeRaw); }
function toRangeRaw(): boolean {
  const s = S.activeStop; if (!s) return false;
  const moved = closureOf(selected()); if (!moved.length) return false;
  const ids = new Set(moved.map((o) => o.id)), dur = video.duration || s.t + DEFAULT_LEN;
  let t0 = s.t; const t1 = Math.min(dur, s.t + Math.max(s.hold, DEFAULT_LEN)); if (t1 - t0 < 1) t0 = Math.max(0, t1 - 1);
  setObjects(S.objects.filter((o) => !ids.has(o.id)));
  moved.forEach((o) => { o.t0 = t0; o.t1 = t1; });
  S.rangeObjs.push(...moved);
  exitStop(); S.selIds = new Set(ids);
  markDirty(); renderAll(); updateTimeline(); buildStopBox();
  toast(`${moved.length} çizim aralık çizimi oldu (${t0.toFixed(1)}–${t1.toFixed(1)} sn)`);
  return true;
}
/** Aralık çizimini şu anki karede durak çizimi yapar (anahtar kareler ve aralık silinir; çizim şu anki konumuyla kalır). */
export function toStop() { undoable(toStopRaw); }
function toStopRaw(): boolean {
  if (S.activeStop) return false;
  const moved = closureOf(selected()); if (!moved.length) return false;
  stopEngine();
  const ids = new Set(moved.map((o) => o.id));
  setObjects(S.objects.filter((o) => !ids.has(o.id)));
  moved.forEach((o) => { delete o.t0; delete o.t1; delete o.kf; delete o.interp; delete o.anim; });
  const st = addStop(); if (!st) return false;
  st.objects.push(...moved); S.selIds = new Set(ids);
  markDirty(); renderAll(); updateTimeline(); buildStopBox();
  toast(`${moved.length} çizim durak çizimi oldu`);
  return true;
}
