import type { Obj, Pt } from "./types";
import { U } from "./units";

export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export function segDist(p: Pt, a: Pt, b: Pt) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
export const polyDist = (p: Pt, pts: Pt[]) => { let m = Infinity; for (let i = 1; i < pts.length; i++) m = Math.min(m, segDist(p, pts[i - 1], pts[i])); return m; };
export function inside(pts: Pt[], x: number, y: number) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; }
  return c;
}
export const centroid = (pts: Pt[]): Pt => { let x = 0, y = 0; pts.forEach((p) => { x += p[0]; y += p[1]; }); return [x / pts.length, y / pts.length]; };
export const qpt = (a: Pt, c: Pt, b: Pt, t: number): Pt => { const m = 1 - t; return [m * m * a[0] + 2 * m * t * c[0] + t * t * b[0], m * m * a[1] + 2 * m * t * c[1] + t * t * b[1]]; };
export const arrowCtrl = (o: Obj): Pt => (o.curved ? o.c : [(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2]);
export const arrowPts = (o: Obj, n = 48): Pt[] => { const c = arrowCtrl(o); const r: Pt[] = []; for (let i = 0; i <= n; i++) r.push(qpt(o.a, c, o.b, i / n)); return r; };
export const ringR = (o: Obj): Pt => { const rx = o.size * U(); return [rx, rx * 0.34]; };
export const spotGeom = (o: Obj) => { const rx = o.size * U(); return { rx, ry: rx * 0.34, h: (o.h != null ? o.h : 230) * U() }; };
export const lerpP = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Görüş hüzmesi: oyuncunun ayağından (p1) baktığı yere (p2) yere yatık silindir / koni. */
export function visionGeom(o: Obj) {
  const dx = o.p2[0] - o.p1[0], dy = o.p2[1] - o.p1[1], L = Math.hypot(dx, dy) || 1;
  const u: Pt = [dx / L, dy / L], n: Pt = [-u[1], u[0]];
  const w1 = (o.bw != null ? o.bw : 34) * U() / 2, w0 = o.form === "koni" ? w1 * 0.12 : w1, sq = 0.35;
  const P = (c: Pt, a: number, b: number): Pt => [c[0] + n[0] * a + u[0] * b, c[1] + n[1] * a + u[1] * b];
  const poly: Pt[] = [P(o.p1, w0, 0), P(o.p2, w1, 0)];
  for (let i = 1; i < 16; i++) { const t = (i / 16) * Math.PI; poly.push(P(o.p2, w1 * Math.cos(t), w1 * sq * Math.sin(t))); }
  poly.push(P(o.p2, -w1, 0), P(o.p1, -w0, 0));
  for (let i = 1; i < 16; i++) { const t = (i / 16) * Math.PI; poly.push(P(o.p1, -w0 * Math.cos(t), -w0 * sq * Math.sin(t))); }
  return { poly, u, n, w0, w1, L, handle: P(o.p2, w1, 0) };
}
