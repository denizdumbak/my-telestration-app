// Ölçüm araçlarının çok adımlı akışları: açı (3 tık) ve saha ızgarası ekleme.
import { S } from "../core/state";
import { add, byId, removeObj, select } from "../core/model";
import { hasCal } from "../core/calib";
import { snap } from "../core/history";
import { render, renderAll } from "../render/overlay";
import { toast } from "../ui/toast";
import { video } from "../video/element";
import { ensureDrawContext } from "./pointer";
import { rangeCtx } from "../core/model";
import type { Pt } from "../core/types";

/** Açı aracı: ilk tık kolun ucu, ikinci tık köşe, üçüncü tık diğer kolun ucu. */
export function angleClick(p: Pt) {
  const d = S.angleDraft;
  if (!d) {
    snap(); const o = add("angle", { a: p, v: p, b: p }); select(o.id); S.angleDraft = { id: o.id, step: 1 };
    if (!hasCal()) toast("Kalibrasyon yok: açı görüntü düzleminde ölçülür (perspektif düzeltilmez)");
    renderAll(); return;
  }
  const o = byId(d.id); if (!o) { S.angleDraft = null; return; }
  if (d.step === 1) { o.v = p; o.b = p; d.step = 2; render(); return; }
  o.b = p; S.angleDraft = null; select(o.id); renderAll();
}
/** Açı çizilirken fare hareketi; true: işlendi. */
export function angleMove(p: Pt): boolean {
  const d = S.angleDraft; if (!d) return false;
  const o = byId(d.id); if (!o) { S.angleDraft = null; return false; }
  if (d.step === 1) { o.v = p; o.b = p; } else o.b = p;
  render(); return true;
}
/** Yarım kalan açıyı iptal eder (Esc, araç değişimi). */
export function cancelAngle() {
  const d = S.angleDraft; if (!d) return;
  S.angleDraft = null; const o = byId(d.id); if (o) { S.undoStack.pop(); removeObj(o.id); renderAll(); }
}

/** Saha ızgarası katmanını ekler. Kalibrasyon yoksa görüntüye düz oturur ve uyarı verilir. Video aralığında tüm videoyu kapsar. */
export function addGrid() {
  const prevTool = S.tool; void prevTool;
  if (!ensureDrawContext()) { /* seç aracında: yine de ekle */ }
  snap(); const o = add("grid", {});
  if (rangeCtx() && video.duration) { o.t0 = 0; o.t1 = video.duration; o.anim = false; }
  select(o.id); renderAll();
  toast(hasCal() ? "Saha ızgarası eklendi: sağ panelden bölge türünü ve opaklığı ayarla" : "Saha ızgarası görüntüye düz oturtuldu. Perspektife oturması için önce saha kalibrasyonu yap (C)");
}
