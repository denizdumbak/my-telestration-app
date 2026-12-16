import { S } from "./state";
import type { Pt } from "./types";

/** Ekran pikselinden tuval pikseline ölçek. */
export const K = () => { const r = S.cv.getBoundingClientRect(); return r.width ? S.cv.width / r.width : 1; };
export const toImg = (e: { clientX: number; clientY: number }): Pt => {
  const r = S.cv.getBoundingClientRect();
  return [(e.clientX - r.left) * S.cv.width / r.width, (e.clientY - r.top) * S.cv.height / r.height];
};
export const clampPt = (p: Pt): Pt => [Math.max(0, Math.min(S.cv.width, p[0])), Math.max(0, Math.min(S.cv.height, p[1]))];
export function fitCanvas() {
  const box = S.cv.parentElement, pad = document.body.classList.contains("focus") || document.body.classList.contains("presenting") ? 0 : 12;
  const w = (box && box.clientWidth ? box.clientWidth : window.innerWidth) - pad * 2, h = (box && box.clientHeight ? box.clientHeight : window.innerHeight) - pad * 2;
  const sc = Math.min(Math.max(w, 40) / S.cv.width, Math.max(h, 40) / S.cv.height);
  S.cv.style.width = Math.floor(S.cv.width * sc) + "px"; S.cv.style.height = Math.floor(S.cv.height * sc) + "px";
  const o = document.getElementById("pcv") as HTMLCanvasElement | null;   // sunum işaretçi katmanı tuvalle aynı boyutta kalır
  if (o) { if (o.width !== S.cv.width || o.height !== S.cv.height) { o.width = S.cv.width; o.height = S.cv.height; } o.style.width = S.cv.style.width; o.style.height = S.cv.style.height; }
}
