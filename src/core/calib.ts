// Saha kalibrasyonu: anahtar kare (zaman) başına homografi. Saha düzlemi (metre) ↔ görüntü (tuval pikseli).
// Kamera hareket ettiği için her anahtar kendi zamanındadır; aradaki karelerde homografi ara değerle bulunur (core/homography lerpHomography).
import { S } from "./state";
import { applyH, fitHomography, invert3, lerpHomography, reprojErrors, rms, wOf, type Mat3, type Pt } from "./homography";
import { templateById } from "./pitch";

export interface CalPt { id: string; img: Pt; pit: Pt }
export interface CalKey { t: number; pts: CalPt[]; H: Mat3; rmse: number; rmseM: number }
export interface Calib { L: number; W: number; keys: CalKey[] }
export interface CalView { H: Mat3; Hi: Mat3 }

export const CAL_EPS = 1 / 60;
export const MIN_POINTS = 4;
export const newCalib = (L = 105, W = 68): Calib => ({ L, W, keys: [] });

/** Anahtarı noktalarından çözer. Noktalar yetersiz ya da dejenereyse null. rmse: görüntüde piksel, rmseM: sahada metre. */
export function solveKey(pts: CalPt[], t: number): CalKey | null {
  if (pts.length < MIN_POINTS) return null;
  const pit = pts.map((p) => p.pit), img = pts.map((p) => p.img), H = fitHomography(pit, img);
  if (!H) return null;
  const Hi = invert3(H); if (!Hi) return null;
  // her nokta kameranın önünde olmalı (w > 0): aksi halde çözüm saha düzlemini ters çeviriyor demektir
  const sgn = Math.sign(wOf(H, pit[0])); if (!sgn || pit.some((p) => Math.sign(wOf(H, p)) !== sgn)) return null;
  const e = reprojErrors(H, pit, img), eM = img.map((p, i) => { const q = applyH(Hi, p); return q ? Math.hypot(q[0] - pit[i][0], q[1] - pit[i][1]) : Infinity; });
  return { t, pts: pts.map((p) => ({ id: p.id, img: [p.img[0], p.img[1]], pit: [p.pit[0], p.pit[1]] })), H, rmse: rms(e), rmseM: rms(eM) };
}
/** Her nokta için yeniden projeksiyon hatası (piksel); noktalar yeniden çözülmeden, verilen anahtarın H'sine göre. */
export const pointErrors = (k: CalKey) => reprojErrors(k.H, k.pts.map((p) => p.pit), k.pts.map((p) => p.img));

// ---- zaman ve önbellek ----
let ver = 0, cacheVer = -1, cacheT = NaN, cacheV: CalView | null = null;
let calTime = 0;
/** Çizim/isabet testi için "şu anki" zaman (kare). Render girişleri ayarlar. */
export const setCalTime = (t: number) => { calTime = t; };
export const getCalTime = () => calTime;
/** Kalibrasyon verisi değiştiğinde çağrılır (önbelleği geçersiz kılar). */
export const bumpCalib = () => { ver++; };

export function viewAt(c: Calib | null, t: number): CalView | null {
  if (!c || !c.keys.length) return null;
  const ks = c.keys; let H: Mat3;
  if (ks.length === 1 || t <= ks[0].t) H = ks[0].H;
  else if (t >= ks[ks.length - 1].t) H = ks[ks.length - 1].H;
  else {
    let i = 0; while (i < ks.length - 2 && t >= ks[i + 1].t) i++;
    const a = ks[i], b = ks[i + 1], s = (t - a.t) / (b.t - a.t);
    H = lerpHomography(a.H, b.H, s, [[0, 0], [c.L, 0], [c.L, c.W], [0, c.W]]);
  }
  const Hi = invert3(H); return Hi ? { H, Hi } : null;
}
/** t anındaki kalibrasyon (önbellekli). */
export function calAt(t: number): CalView | null {
  if (cacheVer === ver && cacheT === t) return cacheV;
  cacheV = viewAt(S.calib, t); cacheVer = ver; cacheT = t; return cacheV;
}
export const cal = () => calAt(calTime);
export const hasCal = () => !!(S.calib && S.calib.keys.length);

/** Tuval noktası → saha (metre). */
export function toPitch(p: Pt, v: CalView | null = cal()): Pt | null { return v ? applyH(v.Hi, p) : null; }
/** Saha (metre) → tuval noktası. */
export function toImage(P: Pt, v: CalView | null = cal()): Pt | null { return v ? applyH(v.H, P) : null; }
/** İki tuval noktası arasındaki saha mesafesi (m); kalibrasyon yoksa null. */
export function pitchDistance(a: Pt, b: Pt, v: CalView | null = cal()): number | null {
  const A = toPitch(a, v), B = toPitch(b, v); return A && B ? Math.hypot(A[0] - B[0], A[1] - B[1]) : null;
}
/** Saha düzleminde merkez (tuval noktası) ve yarıçap (m) ile çember; tuvale izdüşümü n noktalı çokgen. a0, sweep: yay (radyan). */
export function circleImage(center: Pt, rm: number, n = 48, scale = 1, a0 = 0, sweep = Math.PI * 2, v: CalView | null = cal()): Pt[] | null {
  const C = toPitch(center, v); if (!C) return null;
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (sweep * i) / n, q = toImage([C[0] + rm * scale * Math.cos(a), C[1] + rm * scale * Math.sin(a)], v); if (!q) return null; out.push(q); }
  return out;
}

// ---- kalibrasyon verisini düzenleme ----
export function keyAt(t: number): CalKey | undefined { return S.calib ? S.calib.keys.find((k) => Math.abs(k.t - t) < CAL_EPS) : undefined; }
/** Noktalardan anahtarı çözüp t zamanına yazar (zaten varsa değiştirir). Çözülemezse o zamandaki anahtar kaldırılır. Dönüş: çözüm. */
export function commitKey(t: number, pts: CalPt[]): CalKey | null {
  if (!S.calib) S.calib = newCalib();
  const key = solveKey(pts, t), ks = S.calib.keys.filter((k) => Math.abs(k.t - t) >= CAL_EPS);
  if (key) { ks.push(key); ks.sort((a, b) => a.t - b.t); }
  S.calib.keys = ks; if (!ks.length) S.calib = null; bumpCalib(); return key;
}
/** Saha boyutu değişince tüm anahtarların şablon noktaları ve çözümleri yenilenir (görüntü noktaları aynı kalır). */
export function resizePitch(L: number, W: number) {
  if (!S.calib) { S.calibSize = [L, W]; return; }
  S.calib.L = L; S.calib.W = W; S.calibSize = [L, W];
  const old = S.calib.keys; S.calib.keys = [];
  for (const k of old) {
    const pts = k.pts.map((p) => { const tp = templateById(L, W, p.id); return { id: p.id, img: p.img, pit: tp ? tp.pit : p.pit }; });
    const nk = solveKey(pts, k.t); if (nk) S.calib.keys.push(nk);
  }
  if (!S.calib.keys.length) S.calib = null;
  bumpCalib();
}
export function clearCalib() { S.calib = null; S.calibDraft = null; bumpCalib(); }

// ---- proje dosyası ----
export interface CalibData { L: number; W: number; keys: { t: number; pts: CalPt[] }[] }
export const serializeCalib = (): CalibData | undefined => (S.calib && S.calib.keys.length ? { L: S.calib.L, W: S.calib.W, keys: S.calib.keys.map((k) => ({ t: k.t, pts: k.pts })) } : undefined);
/** Projeden okur: homografiler noktalardan yeniden çözülür (dosyadaki sayılara güvenilmez). */
export function loadCalib(d: unknown) {
  S.calib = null; S.calibDraft = null;
  const c = d as CalibData | undefined;
  if (c && typeof c.L === "number" && typeof c.W === "number" && Array.isArray(c.keys)) {
    const cal = newCalib(c.L, c.W);
    for (const k of c.keys) {
      if (typeof k.t !== "number" || !Array.isArray(k.pts)) continue;
      const pts = k.pts.filter((p) => p && Array.isArray(p.img) && Array.isArray(p.pit)) as CalPt[], key = solveKey(pts, k.t);
      if (key) cal.keys.push(key);
    }
    cal.keys.sort((a, b) => a.t - b.t);
    if (cal.keys.length) { S.calib = cal; S.calibSize = [c.L, c.W]; }
  }
  bumpCalib();
}
