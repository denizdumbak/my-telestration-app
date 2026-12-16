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
  const sc = Math.min(window.innerWidth / S.cv.width, window.innerHeight / S.cv.height);
  S.cv.style.width = Math.floor(S.cv.width * sc) + "px"; S.cv.style.height = Math.floor(S.cv.height * sc) + "px";
}
