// Aralık çizimlerinde elle takip: seçili halka/spotlight/görüşü başka bir karede taşıyınca otomatik anahtar kare oluşur.
import { selected, rangeCtx } from "../core/model";
import { isRange } from "../core/range";
import { KF_EPS, kfSel, keysOf, readVals, removeKey, trackable, upsertKey } from "../core/track";
import { snap } from "../core/history";
import { renderAll } from "../render/overlay";
import { curTime } from "../video/element";

/** Taşımadan hemen önce: anahtarı olmayan nesne ilk kez başka bir karede taşınıyorsa, kendi başlangıç anına eski konumunu sabitler. */
export function trackBegin() {
  if (!rangeCtx()) return;
  const t = curTime();
  selected().forEach((o) => { if (isRange(o) && trackable(o) && !keysOf(o).length && Math.abs(t - o.t0) > KF_EPS) upsertKey(o, o.t0, readVals(o)); });
}
/** Taşımadan sonra: anahtar kareli nesnelerin şimdiki konumu bu karenin anahtarı olur. */
export function trackCommit() {
  if (!rangeCtx()) return;
  const t = curTime();
  selected().forEach((o) => { if (isRange(o) && trackable(o) && keysOf(o).length) upsertKey(o, t, readVals(o)); });
}

/** Seçili çizimlere şu an için anahtar kare ekler (konum değişmeden, "bu karede bu konumda dur" demek için). */
export function insertKeyNow(): number {
  if (!rangeCtx()) return 0;
  const t = curTime(); let n = 0;
  selected().forEach((o) => { if (isRange(o) && trackable(o)) { snap(); trackBegin(); upsertKey(o, t, readVals(o)); n++; } });
  if (n) renderAll();
  return n;
}
/** Zaman çizelgesinde seçili anahtar kareyi siler. */
export function deleteSelectedKey(): boolean {
  if (!kfSel.o || !kfSel.k) return false;
  snap(); removeKey(kfSel.o, kfSel.k); kfSel.o = kfSel.k = null; renderAll(); return true;
}
