// Kalibrasyon düzenleme: üzerinde çalışılan kare (taslak), nokta yerleştirme/taşıma/silme. Anahtar, geçerli bir çözüm olduğu sürece (≥4 nokta) anında güncellenir.
import { S } from "./state";
import { applyH } from "./homography";
import { CAL_EPS, MIN_POINTS, calAt, clearCalib, commitKey, keyAt, resizePitch, type CalPt } from "./calib";
import { SIZE_LIMITS, templateById, templatePoints } from "./pitch";
import { curTime } from "../video/element";
import type { Pt } from "./types";

export const calibTime = () => (S.videoMode ? curTime() : 0);
const size = (): [number, number] => (S.calib ? [S.calib.L, S.calib.W] : S.calibSize);

/** Düzenlenen kareye ait taslağı hazırlar. Karede anahtar varsa onu açar; yoksa ve başka anahtarlar varsa, o karenin ara değerli kalibrasyonuyla önceki noktaları tahmini yerlerine koyar. */
export function ensureDraft() {
  const t = calibTime();
  if (S.calibDraft && Math.abs(S.calibDraft.t - t) < CAL_EPS) return S.calibDraft;
  const k = keyAt(t); let pts: CalPt[] = [];
  if (k) pts = k.pts.map((p) => ({ id: p.id, img: [p.img[0], p.img[1]] as Pt, pit: [p.pit[0], p.pit[1]] as Pt }));
  else if (S.calib && S.calib.keys.length) {
    const v = calAt(t), near = S.calib.keys.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    if (v) pts = near.pts.map((p) => ({ id: p.id, pit: p.pit, img: applyH(v.H, p.pit) })).filter((p): p is CalPt => !!p.img && p.img[0] > -50 && p.img[0] < S.cv.width + 50 && p.img[1] > -50 && p.img[1] < S.cv.height + 50);
  }
  S.calibDraft = { t, pts, sel: S.calibDraft ? S.calibDraft.sel : null };
  return S.calibDraft;
}
/** Taslaktaki değişikliği anahtara yazar. */
export function commitDraft() { const d = S.calibDraft; if (d) commitKey(d.t, d.pts); }

export function selectTemplatePoint(id: string | null) { ensureDraft().sel = id; }
/** Seçili şablon noktasını görüntüde p'ye yerleştirir (varsa taşır). */
export function placePoint(p: Pt, id?: string): boolean {
  const d = ensureDraft(), pid = id || d.sel; if (!pid) return false;
  const [L, W] = size(), tp = templateById(L, W, pid); if (!tp) return false;
  const ex = d.pts.find((q) => q.id === pid);
  if (ex) ex.img = [p[0], p[1]]; else d.pts.push({ id: pid, img: [p[0], p[1]], pit: tp.pit });
  commitDraft(); return true;
}
export function movePoint(id: string, p: Pt) { const d = ensureDraft(), q = d.pts.find((x) => x.id === id); if (!q) return; q.img = [p[0], p[1]]; commitDraft(); }
export function removePoint(id: string) { const d = ensureDraft(); d.pts = d.pts.filter((p) => p.id !== id); commitDraft(); }
export function pointAt(p: Pt, tol: number): CalPt | null {
  const d = S.calibDraft; if (!d) return null;
  let best: CalPt | null = null, bd = tol;
  for (const q of d.pts) { const dd = Math.hypot(q.img[0] - p[0], q.img[1] - p[1]); if (dd <= bd) { bd = dd; best = q; } }
  return best;
}
export const nextUnplaced = (): string | null => { const d = ensureDraft(), [L, W] = size(); const t = templatePoints(L, W).find((p) => !d.pts.some((q) => q.id === p.id)); return t ? t.id : null; };

export function setPitchSize(L: number, W: number) {
  L = Math.max(SIZE_LIMITS.minL, Math.min(SIZE_LIMITS.maxL, L)); W = Math.max(SIZE_LIMITS.minW, Math.min(SIZE_LIMITS.maxW, W));
  resizePitch(L, W);
  if (S.calibDraft) { const d = S.calibDraft; d.pts = d.pts.map((p) => { const tp = templateById(L, W, p.id); return tp ? { ...p, pit: tp.pit } : p; }); }
}
/** Bu kareye ait anahtarı siler. */
export function deleteKeyAt(t: number) { const d = S.calibDraft; if (d && Math.abs(d.t - t) < CAL_EPS) d.pts = []; commitKey(t, []); }
export function resetCalibration() { clearCalib(); }
export { MIN_POINTS };
