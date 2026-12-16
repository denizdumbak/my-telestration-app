// Saha kalibrasyonu aracının tuval etkileşimi: seçili şablon noktasını görüntüye yerleştirme, işaretli noktaları sürükleme.
import { S } from "../core/state";
import { K } from "../core/canvas";
import { snap } from "../core/history";
import { ensureDraft, movePoint, nextUnplaced, placePoint, pointAt, selectTemplatePoint } from "../core/calib-edit";
import { clampPt } from "../core/canvas";
import { render, renderAll } from "../render/overlay";
import { toast } from "../ui/toast";
import type { Drag, Pt } from "../core/types";

export function calibDown(p: Pt) {
  const d = ensureDraft(), hit = pointAt(p, 12 * K());
  if (hit) { snap(); d.sel = hit.id; S.drag = { kind: "calpt", i: 0, create: false } as Drag; (S.drag as Drag & { pid?: string }).pid = hit.id; renderAll(); return; }
  if (d.sel) {
    snap(); const id = d.sel, q = clampPt(p);
    placePoint(q, id);
    S.drag = { kind: "calpt" } as Drag; (S.drag as Drag & { pid?: string }).pid = id;
    renderAll(); return;
  }
  toast("Önce sağ panelden saha şablonunda bir nokta seç");
}
export function calibMove(p: Pt, drag: Drag | null) {
  if (!drag) { S.cv.style.cursor = pointAt(p, 12 * K()) ? "grab" : S.calibDraft && S.calibDraft.sel ? "crosshair" : "default"; return; }
  const pid = (drag as Drag & { pid?: string }).pid; if (!pid) return;
  movePoint(pid, clampPt(p)); render();
}
export function calibUp() {
  const drag = S.drag as (Drag & { pid?: string }) | null;
  S.drag = null;
  const d = S.calibDraft;
  if (d && drag && drag.pid && d.sel === drag.pid) {
    // Yerleştirilen nokta bittiyse sıradaki yerleştirilmemiş şablon noktası otomatik seçilmez; seçim temizlenir (kullanıcı sırayı kendi belirler)
    selectTemplatePoint(null);
  }
  void nextUnplaced;
  renderAll();
}
