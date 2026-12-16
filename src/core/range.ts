// Aralık çizimleri: her çizimin [t0, t1] görünme aralığı vardır (sn). Durak çizimlerinde t0 yoktur.
import type { Obj } from "./types";

export const ENTRY = 1.0;         // giriş animasyonu süresi (sn), MDUR ile aynı
export const EXIT = 0.7;          // çıkış animasyonu süresi (sn)
export const DEFAULT_LEN = 4;     // yeni aralık çizimi varsayılan uzunluğu (sn)
export const MIN_LEN = 0.2;       // aralığın en kısa hâli (sn)
const EPS = 1e-6;

export const isRange = (o: Obj) => typeof o.t0 === "number";
export const inRange = (o: Obj, t: number) => !isRange(o) || (t >= o.t0 - EPS && t <= (typeof o.t1 === "number" ? o.t1 : Infinity) + EPS);

/** t anındaki giriş/çıkış ilerlemesi: 0..1 giriş (ya da ters yönde çıkış), 1'in üstü yerleşmiş (1 + bekleme/ENTRY).
 *  animate=false ya da çizimin animasyonu kapalıysa sert kesim. noExit: dondurulmuş karede çıkış hesaplanmaz. */
export function rangeProgress(o: Obj, t: number, animate: boolean, noExit = false): number {
  if (!animate) return 1;
  if (o.anim === false) return 1 + Math.max(0, t - o.t0) / ENTRY;
  const len = Math.max(MIN_LEN, o.t1 - o.t0), en = Math.min(ENTRY, len * 0.5), ex = Math.min(EXIT, len * 0.35);
  if (!noExit && t > o.t1 - ex) return Math.max(0, (o.t1 - t) / ex);
  if (t < o.t0 + en) return Math.max(0, (t - o.t0) / en);
  return 1 + (t - o.t0 - en) / ENTRY;
}

/** t anında görünen aralık çizimleri. Halkası görünmeyen bağlantı ve etiket de gizlenir (havada kalmasın). */
export function visibleRange(list: Obj[], t: number): Obj[] {
  const vis = list.filter((o) => inRange(o, t));
  if (vis.length === list.length && !list.some((o) => o.type === "link" || (o.type === "label" && o.anchor != null))) return vis;
  const ids = new Set(vis.map((o) => o.id)), all = new Map(list.map((o) => [o.id, o]));
  const ok = (ref: unknown) => typeof ref !== "number" || !all.has(ref) || ids.has(ref);
  return vis.filter((o) => (o.type === "link" ? ok(o.from) && ok(o.to) : o.type === "label" && o.anchor != null ? ok(o.anchor) : true));
}

