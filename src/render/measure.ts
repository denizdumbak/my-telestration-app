// Ölçüm çizimleri: mesafe, açı, alan etiketi, büyüteç ve saha ızgarası. Değerler çizim anındaki kalibrasyondan hesaplanır
// (kalibrasyon yoksa piksel cinsinden ve uyarıyla gösterilir).
import { S } from "../core/state";
import { U } from "../core/units";
import { col, rgba } from "../core/color";
import { cal, hasCal, pitchDistance, toImage, toPitch } from "../core/calib";
import { centroid } from "../core/geometry";
import { channelEdges, CHANNEL_NAMES, polyArea, thirdEdgesX, zoneEdgesX, zoneEdgesY } from "../core/pitch";
import type { Obj, Pt } from "../core/types";

type G = CanvasRenderingContext2D;
export const WARN_COLOR = "#FFB020";
const font = (px: number, w = 700) => `${w} ${px}px "Barlow Condensed", "Barlow", sans-serif`;
export const fmtNum = (v: number, d: number) => v.toFixed(d).replace(".", ",");
const fmtLen = (m: number) => `${fmtNum(m, m < 10 ? 2 : 1)} m`;

export interface Measure { value: number; unit: "m" | "m²" | "px" | "px²" | "°"; calibrated: boolean; text: string }
export function measureDist(o: Obj): Measure {
  const m = pitchDistance(o.a, o.b);
  if (m != null) return { value: m, unit: "m", calibrated: true, text: fmtLen(m) };
  const px = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]);
  return { value: px, unit: "px", calibrated: false, text: `⚠ ${Math.round(px)} px` };
}
export function measureAngle(o: Obj): Measure {
  const cp = [o.a, o.v, o.b].map((p: Pt) => toPitch(p)), calibrated = cp.every(Boolean);
  const P = calibrated ? (cp as Pt[]) : [o.a, o.v, o.b] as Pt[];
  const ax = P[0][0] - P[1][0], ay = P[0][1] - P[1][1], bx = P[2][0] - P[1][0], by = P[2][1] - P[1][1];
  const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
  const deg = la && lb ? (Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)))) * 180) / Math.PI : 0;
  return { value: deg, unit: "°", calibrated, text: `${fmtNum(deg, 1)}°` };
}
export function measureArea(o: Obj): Measure {
  const pit = (o.pts as Pt[]).map((p) => toPitch(p));
  if (pit.every(Boolean)) { const a = polyArea(pit as Pt[]); return { value: a, unit: "m²", calibrated: true, text: `${fmtNum(a, a < 100 ? 1 : 0)} m²` }; }
  const a = polyArea(o.pts as Pt[]); return { value: a, unit: "px²", calibrated: false, text: `⚠ ${Math.round(a)} px²` };
}

/** Koyu yuvarlatılmış etiket; uyarılı (kalibrasyonsuz) değerler amber renkte. */
function pill(g: G, text: string, x: number, y: number, size: number, warn: boolean, color = "#FFFFFF", sub?: string) {
  g.save(); g.font = font(size); g.textBaseline = "middle"; g.textAlign = "center";
  const w = Math.max(g.measureText(text).width, sub ? g.measureText(sub).width * 0.8 : 0) + size * 0.9, h = size * (sub ? 2.4 : 1.55);
  g.fillStyle = "rgba(16,20,18,.88)"; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, size * 0.3); g.fill();
  g.strokeStyle = warn ? WARN_COLOR : col(color); g.globalAlpha *= 0.9; g.lineWidth = Math.max(1, size * 0.07); g.stroke(); g.globalAlpha /= 0.9;
  g.fillStyle = warn ? WARN_COLOR : "#FFFFFF";
  if (sub) { g.font = font(size * 0.78, 600); g.fillStyle = "#cfd8d3"; g.fillText(sub, x, y - size * 0.62); g.font = font(size); g.fillStyle = warn ? WARN_COLOR : "#FFFFFF"; g.fillText(text, x, y + size * 0.4); }
  else g.fillText(text, x, y + size * 0.03);
  g.restore();
}

export function drawDist(g: G, o: Obj) {
  const u = U(), a = o.a as Pt, b = o.b as Pt, m = measureDist(o), len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len, tick = 8 * u;
  g.save(); g.strokeStyle = col(o.color); g.lineWidth = (o.w || 3) * u; g.lineCap = "round";
  if (o.dashed) g.setLineDash([o.w * u * 3, o.w * u * 2.4]);
  g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); g.setLineDash([]);
  g.beginPath(); for (const p of [a, b]) { g.moveTo(p[0] - nx * tick, p[1] - ny * tick); g.lineTo(p[0] + nx * tick, p[1] + ny * tick); } g.stroke();
  const side = ny > 0 || (ny === 0 && nx > 0) ? -1 : 1;     // etiket çizginin hep üst tarafında
  pill(g, m.text, (a[0] + b[0]) / 2 + nx * 18 * u * side, (a[1] + b[1]) / 2 + ny * 18 * u * side, (o.size || 17) * u, !m.calibrated, o.color);
  g.restore();
}

export function drawAngle(g: G, o: Obj) {
  const u = U(), a = o.a as Pt, v = o.v as Pt, b = o.b as Pt, m = measureAngle(o);
  g.save(); g.strokeStyle = col(o.color); g.lineWidth = (o.w || 3) * u; g.lineCap = "round"; g.lineJoin = "round";
  g.beginPath(); g.moveTo(...a); g.lineTo(...v); g.lineTo(...b); g.stroke();
  const a1 = Math.atan2(a[1] - v[1], a[0] - v[0]), a2 = Math.atan2(b[1] - v[1], b[0] - v[0]);
  let d = a2 - a1; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  const r = Math.min(46 * u, Math.min(Math.hypot(a[0] - v[0], a[1] - v[1]), Math.hypot(b[0] - v[0], b[1] - v[1])) * 0.6);
  if (r > 4) { g.beginPath(); g.arc(v[0], v[1], r, a1, a1 + d, d < 0); g.lineWidth = Math.max(1.5, (o.w || 3) * u * 0.7); g.stroke(); }
  const mid = a1 + d / 2, lr = r + 26 * u;
  pill(g, m.text, v[0] + Math.cos(mid) * lr, v[1] + Math.sin(mid) * lr, (o.size || 17) * u, !m.calibrated, o.color);
  g.restore();
}

/** Alan ölçümü: çokgenin ortasında m² (kalibrasyon yoksa px² ve uyarı) ve isteğe bağlı etiket. */
export function drawAreaMeasure(g: G, o: Obj) {
  const m = measureArea(o), c = centroid(o.pts as Pt[]);
  pill(g, m.text, c[0], c[1], (o.msize || 18) * U(), !m.calibrated, "#FFFFFF", o.mlabel ? String(o.mlabel) : undefined);
}

const lensBuf = document.createElement("canvas"), lensG = lensBuf.getContext("2d")!;
/** Büyüteç: dairenin içi, altındaki görüntünün (ve altındaki çizimlerin) 2-4 kat büyütülmüş hâli. Kaynak bölge önce ara tuvale kopyalanır (dairenin kendisi kaynağı bozmasın). */
export function drawLens(g: G, o: Obj) {
  const u = U(), r = Math.max(10, (o.size || 60) * u), z = Math.max(1.2, o.zoom || 2.5), s = (2 * r) / z, d = Math.ceil(2 * r);
  if (lensBuf.width !== d || lensBuf.height !== d) { lensBuf.width = d; lensBuf.height = d; }
  lensG.save(); lensG.clearRect(0, 0, d, d); lensG.imageSmoothingEnabled = true; lensG.imageSmoothingQuality = "high";
  lensG.fillStyle = "#101412"; lensG.fillRect(0, 0, d, d);
  try { lensG.drawImage(g.canvas, o.x - s / 2, o.y - s / 2, s, s, 0, 0, d, d); } catch (_) { /* kaynak bölge tuval dışında */ }
  lensG.restore();
  g.save();
  g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 10 * u; g.beginPath(); g.arc(o.x, o.y, r, 0, Math.PI * 2); g.fillStyle = "#101412"; g.fill(); g.shadowBlur = 0;
  g.save(); g.beginPath(); g.arc(o.x, o.y, r, 0, Math.PI * 2); g.clip(); g.drawImage(lensBuf, o.x - r, o.y - r, 2 * r, 2 * r); g.restore();
  g.beginPath(); g.arc(o.x, o.y, r, 0, Math.PI * 2); g.strokeStyle = col(o.color || "#FFFFFF"); g.lineWidth = Math.max(2, 3.5 * u); g.stroke();
  if (o.badge !== false) { const bs = Math.max(11, 15 * u), bx = o.x + r * 0.72, by = o.y + r * 0.72; pill(g, `×${fmtNum(z, z % 1 ? 1 : 0)}`, bx, by, bs, false); }
  g.restore();
}

// ---- saha ızgarası ----
interface ZoneCell { x0: number; x1: number; y0: number; y1: number; w: number; label?: string }
/** Izgara için saha→tuval dönüşümü: kalibrasyon varsa perspektife oturur, yoksa görüntü dikdörtgenine düz oturtulur. */
function gridProjector(): { proj: (P: Pt) => Pt | null; L: number; W: number; flat: boolean } {
  const L = S.calib ? S.calib.L : S.calibSize[0], W = S.calib ? S.calib.W : S.calibSize[1], c = cal();
  if (c) return { proj: (P) => toImage(P, c), L, W, flat: false };
  const cw = S.cv.width, ch = S.cv.height;
  return { proj: (P) => [cw * (0.04 + 0.92 * (P[0] / L)), ch * (0.1 + 0.8 * (P[1] / W))], L, W, flat: true };
}
export const gridOn = (o: Obj) => !!(o.z18 || o.ch5 || o.th3);
export function drawGrid(g: G, o: Obj) {
  if (!gridOn(o)) return;
  const { proj, L, W } = gridProjector(), u = U(), c = o.color || "#FFFFFF", op = o.op != null ? o.op : 0.25, fs = (o.fs || 15) * u;
  const quad = (x0: number, x1: number, y0: number, y1: number) => [proj([x0, y0]), proj([x1, y0]), proj([x1, y1]), proj([x0, y1])] as (Pt | null)[];
  const fill = (cell: ZoneCell, alpha: number) => {
    const q = quad(cell.x0, cell.x1, cell.y0, cell.y1); if (q.some((p) => !p)) return;
    g.beginPath(); g.moveTo(...q[0]!); for (let i = 1; i < 4; i++) g.lineTo(...q[i]!); g.closePath(); g.fillStyle = rgba(c, alpha); g.fill();
  };
  const seg = (a: Pt, b: Pt) => { const p = proj(a), q = proj(b); if (!p || !q) return; g.moveTo(...p); g.lineTo(...q); };
  const text = (t: string, X: number, Y: number, size = fs) => { const p = proj([X, Y]); if (!p) return; g.save(); g.font = font(size, 700); g.textAlign = "center"; g.textBaseline = "middle"; g.shadowColor = "rgba(0,0,0,.7)"; g.shadowBlur = size * 0.3; g.fillStyle = rgba(c, Math.min(1, 0.6 + op)); g.fillText(t, p[0], p[1]); g.restore(); };
  g.save(); g.lineCap = "round";
  const lines = (xs: number[], ys: number[], width: number, dash: number[], alpha: number) => {
    g.save(); g.strokeStyle = rgba(c, alpha); g.lineWidth = width * u; g.setLineDash(dash.map((d) => d * u)); g.beginPath();
    xs.forEach((x) => seg([x, 0], [x, W])); ys.forEach((y) => seg([0, y], [L, y])); g.stroke(); g.restore();
  };
  const outline = () => { g.save(); g.strokeStyle = rgba(c, 0.9); g.lineWidth = 2 * u; g.beginPath(); seg([0, 0], [L, 0]); seg([L, 0], [L, W]); seg([L, W], [0, W]); seg([0, W], [0, 0]); g.stroke(); g.restore(); };
  if (o.ch5) {
    const ys = channelEdges(W);
    for (let i = 0; i < 5; i++) fill({ x0: 0, x1: L, y0: ys[i], y1: ys[i + 1], w: 1 }, op * (i === 1 || i === 3 ? 1.5 : 0.7));
    lines([], ys.slice(1, 5), 2.2, [10, 7], 0.95);
    if (o.labels !== false) for (let i = 0; i < 5; i++) text(CHANNEL_NAMES[i], L * 0.06, (ys[i] + ys[i + 1]) / 2);
  }
  if (o.z18) {
    const xs = zoneEdgesX(L), ys = zoneEdgesY(W);
    for (let ci = 0; ci < 6; ci++) for (let ri = 0; ri < 3; ri++) if ((ci + ri) % 2 === 0) fill({ x0: xs[ci], x1: xs[ci + 1], y0: ys[ri], y1: ys[ri + 1], w: 1 }, op);
    lines(xs.slice(1, 6), ys.slice(1, 3), 1.6, [], 0.85);
    if (o.labels !== false) for (let ci = 0; ci < 6; ci++) for (let ri = 0; ri < 3; ri++) text(String(ci * 3 + ri + 1), (xs[ci] + xs[ci + 1]) / 2, (ys[ri] + ys[ri + 1]) / 2, fs * 1.15);
  }
  if (o.th3) {
    const xs = thirdEdgesX(L);
    lines(xs.slice(1, 3), [], 3.2, [], 0.95);
    if (o.labels !== false) for (let i = 0; i < 3; i++) text(`${i + 1}. bölüm`, (xs[i] + xs[i + 1]) / 2, W * 0.96, fs * 0.95);
  }
  outline();
  g.restore();
}
/** Izgaranın kapladığı tuval dikdörtgeni (çim maskesi sınırı): saha köşelerinin izdüşümü. */
export function gridBounds(): [number, number, number, number] | null {
  const { proj, L, W } = gridProjector(); const q = ([[0, 0], [L, 0], [L, W], [0, W]] as Pt[]).map(proj);
  if (q.some((p) => !p)) return null;
  const xs = q.map((p) => p![0]), ys = q.map((p) => p![1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
export { hasCal };
