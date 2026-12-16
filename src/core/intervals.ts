import type { Obj, Stop } from "./types";

/** Bir çizimin ekranda göründüğü aralık (sn). Şimdi: durağın donma süresi; çizimin kendi t0/t1 alanı varsa (Faz 1b) o kullanılır. */
export function objInterval(o: Obj, stop: Stop | null, dur: number): [number, number] {
  if (typeof o.t0 === "number") return [o.t0, typeof o.t1 === "number" ? o.t1 : dur];
  if (!stop) return [0, dur];
  return [stop.t, Math.min(dur, stop.t + stop.hold)];
}

const STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800];
/** Cetvelde iki etiket arası en az minPx kalacak en küçük adım (sn). */
export function rulerStep(duration: number, laneW: number, minPx = 70): number {
  return STEPS.find((s) => (s / duration) * laneW >= minPx) || STEPS[STEPS.length - 1];
}
/** Sürgü değeri (0-100) ↔ yakınlaştırma (1..max), logaritmik. */
export const zoomFromSlider = (v: number, max: number) => Math.pow(max, v / 100);
export const sliderFromZoom = (z: number, max: number) => Math.round((Math.log(z) / Math.log(max)) * 100);
