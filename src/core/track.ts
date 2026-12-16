// Anahtar kare takibi: halka, spotlight ve görüş başlangıcı zamana göre konum anahtarları taşır.
// Canlı nesne (o.x, o.y ya da o.p1, o.p2) her zaman "şu anki zamandaki" değeri tutar; applyKeyframes zaman değişince bunu yeniler.
// Böylece isabet testi, tutamaçlar, bağlantılar ve etiketler (hepsi canlı değere bakar) hiç değişmeden takibi izler.
import type { Obj } from "./types";

export interface Kf { t: number; v: number[] }
export type Interp = "smooth" | "linear";
/** İki anahtar kare bu kadar (sn) yakınsa aynı kare sayılır (30 fps'te yarım kare). */
export const KF_EPS = 1 / 60;

export const isVisionObj = (o: Obj) => o.type === "shape" && o.kind === "vision";
export const trackable = (o: Obj) => o.type === "ring" || o.type === "spot" || o.type === "lens" || isVisionObj(o);
export const readVals = (o: Obj): number[] => (isVisionObj(o) ? [o.p1[0], o.p1[1], o.p2[0], o.p2[1]] : [o.x, o.y]);
export function writeVals(o: Obj, v: number[]) {
  if (isVisionObj(o)) { o.p1 = [v[0], v[1]]; o.p2 = [v[2], v[3]]; } else { o.x = v[0]; o.y = v[1]; }
}
export const keysOf = (o: Obj): Kf[] => (Array.isArray(o.kf) ? (o.kf as Kf[]) : []);

/** Verilen anahtarlarla t anındaki değer. "smooth": Catmull-Rom (sonlu fark teğetli Hermite), "linear": doğrusal. Uçlarda ilk/son değer korunur. */
export function interpolate(keys: Kf[], t: number, mode: Interp = "smooth"): number[] {
  const n = keys.length;
  if (!n) return [];
  if (n === 1 || t <= keys[0].t) return keys[0].v.slice();
  if (t >= keys[n - 1].t) return keys[n - 1].v.slice();
  let i = 0; while (i < n - 2 && t >= keys[i + 1].t) i++;
  const k0 = keys[i], k1 = keys[i + 1], h = k1.t - k0.t, s = (t - k0.t) / h;
  if (mode === "linear") return k0.v.map((a, j) => a + (k1.v[j] - a) * s);
  const s2 = s * s, s3 = s2 * s, h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
  return k0.v.map((a, j) => {
    const b = k1.v[j];
    const m0 = i === 0 ? (b - a) / h : (b - keys[i - 1].v[j]) / (k1.t - keys[i - 1].t);
    const m1 = i + 1 === n - 1 ? (b - a) / h : (keys[i + 2].v[j] - a) / (keys[i + 2].t - k0.t);
    return h00 * a + h10 * h * m0 + h01 * b + h11 * h * m1;
  });
}

/** Anahtar kare ekler ya da (aynı karedeyse) günceller; listeyi zamana göre sıralı tutar. */
export function upsertKey(o: Obj, t: number, v: number[]): Kf {
  if (!Array.isArray(o.kf)) o.kf = [];
  const ks = o.kf as Kf[], ex = ks.find((k) => Math.abs(k.t - t) < KF_EPS);
  if (ex) { ex.v = v.slice(); return ex; }
  const k = { t, v: v.slice() }; ks.push(k); ks.sort((a, b) => a.t - b.t); return k;
}
export function removeKey(o: Obj, k: Kf) {
  o.kf = keysOf(o).filter((x) => x !== k);
  if (!(o.kf as Kf[]).length) delete o.kf;
}
/** Anahtar karenin zamanını değiştirir; başka bir anahtara çok yaklaşırsa durur. */
export function moveKey(o: Obj, k: Kf, t: number, lo: number, hi: number) {
  const others = keysOf(o).filter((x) => x !== k);
  let nt = Math.max(lo, Math.min(hi, t));
  for (const x of others) if (Math.abs(x.t - nt) < KF_EPS) nt = x.t + (nt >= x.t ? 1 : -1) * KF_EPS;
  k.t = nt; (o.kf as Kf[]).sort((a, b) => a.t - b.t);
}
/** Aralık çizimi taşındığında anahtar kareler de aynı miktarda kayar. */
export function shiftKeys(o: Obj, dt: number) { keysOf(o).forEach((k) => { k.t += dt; }); }

/** Listedeki anahtar kareli nesnelerin canlı değerlerini t anına getirir. */
export function applyKeyframes(list: Obj[], t: number) {
  for (const o of list) {
    if (!o.kf || !(o.kf as Kf[]).length || !trackable(o)) continue;
    writeVals(o, interpolate(o.kf as Kf[], t, o.interp === "linear" ? "linear" : "smooth"));
  }
}

/** Zaman çizelgesinde seçili anahtar kare (Del ile silinir). */
export const kfSel: { o: Obj | null; k: Kf | null } = { o: null, k: null };
