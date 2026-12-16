import type { Obj, Pt } from "./types";
import { U } from "./units";
import { cal, circleImage, toImage, toPitch } from "./calib";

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
/** Nesne saha düzleminde metre ölçüsüyle mi çiziliyor? (kalibrasyonlu bağlamda oluşturulmuş ve şu an kalibrasyon var) */
export const pmOn = (o: Obj) => !!o.pm && cal() !== null;
/** Saha düzleminde merkezi (o.x, o.y) olan rm metre yarıçaplı çemberin tuval izdüşümünün yarı genişliği/yüksekliği. */
function groundHalfExtents(o: Obj, rm: number): Pt | null {
  const poly = circleImage([o.x, o.y], rm, 16); if (!poly) return null;
  let rx = 0, ry = 0; for (const q of poly) { rx = Math.max(rx, Math.abs(q[0] - o.x)); ry = Math.max(ry, Math.abs(q[1] - o.y)); }
  return [Math.max(rx, 1), Math.max(ry, 1)];
}
export const RING_RM = 1.2, SPOT_RM = 1.2, VISION_BWM = 8;
export const ringRm = (o: Obj) => (o.rm != null ? o.rm : RING_RM);
export const ringR = (o: Obj): Pt => { if (pmOn(o)) { const e = groundHalfExtents(o, ringRm(o)); if (e) return e; } const rx = o.size * U(); return [rx, rx * 0.34]; };
/** Halka çemberinin (ya da yayının) tuval çokgeni: saha düzleminde gerçek çember. Kalibrasyonsuzsa null (eski elips çizimi). */
export function ringPts(o: Obj, scale = 1, a0 = 0, sweep = Math.PI * 2, n = 56): Pt[] | null { return pmOn(o) ? circleImage([o.x, o.y], ringRm(o), n, scale, a0, sweep) : null; }
export const spotGeom = (o: Obj) => {
  if (o.type === "spot" && pmOn(o)) { const e = groundHalfExtents(o, o.rm != null ? o.rm : SPOT_RM); if (e) return { rx: e[0], ry: e[1], h: (o.h != null ? o.h : 230) * U() }; }
  const rx = o.size * U(); return { rx, ry: rx * 0.34, h: (o.h != null ? o.h : 230) * U() };
};
/** Dikdörtgen / elips şekli saha düzleminde (eksenlere paralel) çizilen çokgen; p1, p2 saha noktalarına çevrilir. */
export function shapePoly(o: Obj): Pt[] | null {
  if (!pmOn(o) || o.type !== "shape" || o.kind === "vision") return null;
  const A = toPitch(o.p1), B = toPitch(o.p2); if (!A || !B) return null;
  const out: Pt[] = [];
  if (o.kind === "rect") { for (const P of [[A[0], A[1]], [B[0], A[1]], [B[0], B[1]], [A[0], B[1]]] as Pt[]) { const q = toImage(P); if (!q) return null; out.push(q); } return out; }
  const cx = (A[0] + B[0]) / 2, cy = (A[1] + B[1]) / 2, rx = Math.abs(B[0] - A[0]) / 2, ry = Math.abs(B[1] - A[1]) / 2;
  for (let i = 0; i < 64; i++) { const a = (i / 64) * Math.PI * 2, q = toImage([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); if (!q) return null; out.push(q); }
  return out;
}
export const lerpP = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Görüş hüzmesi: oyuncunun ayağından (p1) baktığı yere (p2) yere yatık silindir / koni.
 *  Kalibrasyonlu bağlamda hüzme saha düzleminde (metre) kurulur ve tuvale izdüşürülür: uç gerçek yarım daire, genişlik metre.
 *  at(d, a): hüzme çerçevesinde (yerel birim: piksel ya da metre) p1'den d ileride, a yanda tuval noktası. across(p): p noktasının p2'deki yan ofseti (yerel birim). */
export function visionGeom(o: Obj) {
  const pm = pmOn(o), A = pm ? toPitch(o.p1) : null, B = pm ? toPitch(o.p2) : null;
  if (pm && A && B) {
    const dx = B[0] - A[0], dy = B[1] - A[1], Lm = Math.hypot(dx, dy) || 1, u: Pt = [dx / Lm, dy / Lm], n: Pt = [-u[1], u[0]];
    const w1 = (o.bwm != null ? o.bwm : VISION_BWM) / 2, w0 = o.form === "koni" ? w1 * 0.12 : w1;
    const Pm = (c: Pt, a: number, b: number): Pt => [c[0] + n[0] * a + u[0] * b, c[1] + n[1] * a + u[1] * b];
    const img = (P: Pt): Pt => toImage(P) || [0, 0];
    const poly: Pt[] = [img(Pm(A, w0, 0)), img(Pm(B, w1, 0))];
    for (let i = 1; i < 16; i++) { const t = (i / 16) * Math.PI; poly.push(img(Pm(B, w1 * Math.cos(t), w1 * Math.sin(t)))); }
    poly.push(img(Pm(B, -w1, 0)), img(Pm(A, -w0, 0)));
    for (let i = 1; i < 16; i++) { const t = (i / 16) * Math.PI; poly.push(img(Pm(A, -w0 * Math.cos(t), -w0 * Math.sin(t)))); }
    const L = Math.hypot(o.p2[0] - o.p1[0], o.p2[1] - o.p1[1]) || 1, ui: Pt = [(o.p2[0] - o.p1[0]) / L, (o.p2[1] - o.p1[1]) / L], ni: Pt = [-ui[1], ui[0]];
    const handle = img(Pm(B, w1, 0)), w1px = Math.hypot(handle[0] - o.p2[0], handle[1] - o.p2[1]) || 1;
    return { poly, u: ui, n: ni, w0: o.form === "koni" ? w1px * 0.12 : w1px, w1: w1px, L, handle, pm: true as const,
      lw: { L: Lm, w0, w1 }, at: (d: number, a: number): Pt => img(Pm(A, a, d)), across: (p: Pt) => { const P = toPitch(p); return P ? (P[0] - B[0]) * n[0] + (P[1] - B[1]) * n[1] : 0; } };
  }
  const dx = o.p2[0] - o.p1[0], dy = o.p2[1] - o.p1[1], L = Math.hypot(dx, dy) || 1;
  const u: Pt = [dx / L, dy / L], n: Pt = [-u[1], u[0]];
  const w1 = (o.bw != null ? o.bw : 34) * U() / 2, w0 = o.form === "koni" ? w1 * 0.12 : w1, sq = 0.35;
  const P = (c: Pt, a: number, b: number): Pt => [c[0] + n[0] * a + u[0] * b, c[1] + n[1] * a + u[1] * b];
  const poly: Pt[] = [P(o.p1, w0, 0), P(o.p2, w1, 0)];
  for (let i = 1; i < 16; i++) { const t = (i / 16) * Math.PI; poly.push(P(o.p2, w1 * Math.cos(t), w1 * sq * Math.sin(t))); }
  poly.push(P(o.p2, -w1, 0), P(o.p1, -w0, 0));
  for (let i = 1; i < 16; i++) { const t = (i / 16) * Math.PI; poly.push(P(o.p1, -w0 * Math.cos(t), -w0 * sq * Math.sin(t))); }
  return { poly, u, n, w0, w1, L, handle: P(o.p2, w1, 0), pm: false as const, lw: { L, w0, w1 },
    at: (d: number, a: number): Pt => P(o.p1, a, d), across: (p: Pt) => (p[0] - o.p2[0]) * n[0] + (p[1] - o.p2[1]) * n[1] };
}
