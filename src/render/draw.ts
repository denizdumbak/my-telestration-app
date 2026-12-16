import { S } from "../core/state";
import { U } from "../core/units";
import { col, rgba } from "../core/color";
import { arrowCtrl, dist, qpt, ringPts, ringR, shapePoly, spotGeom, visionGeom } from "../core/geometry";
import { drawAngle, drawDist, drawGrid, drawLens, drawAreaMeasure } from "./measure";
import { byId, endPt, labelPos, ringOp, ringSw } from "../core/model";
import type { Obj, Pt } from "../core/types";

export type G = CanvasRenderingContext2D;
/** Etiket ve yazıların sınır kutuları (isabet testi için çizim sırasında doldurulur). */
export const bbox = new Map<number, [number, number, number, number]>();

export function hatchPattern(g: G, color: string, op: number) {
  const sp = Math.max(8, Math.round(S.cv.width * 0.011));
  const t = document.createElement("canvas"); t.width = t.height = sp; const h = t.getContext("2d")!;
  h.fillStyle = rgba(color, op * 0.3); h.fillRect(0, 0, sp, sp);
  h.strokeStyle = rgba(color, Math.min(1, op + 0.45)); h.lineWidth = sp * 0.32;
  h.beginPath(); h.moveTo(-1, sp + 1); h.lineTo(sp + 1, -1); h.moveTo(-1, 1); h.lineTo(1, -1); h.moveTo(sp - 1, sp + 1); h.lineTo(sp + 1, sp - 1); h.stroke();
  return g.createPattern(t, "repeat")!;
}
export const fontStr = (font: string, size: number, bold: boolean) => `${bold ? 700 : 600} ${size}px "${font}", "Barlow Condensed", sans-serif`;

/** Görüşte tarama: koninin içinde oyuncudan baktığı yere ilerleyen kavisli ışık dalgası (yön değişmez). */
export function scanWave(g: G, o: Obj, q: number, a: number) {
  if (q <= 0 || q >= 1 || a <= 0) return;
  const V = visionGeom(o), { L, w0, w1 } = V.lw, d = L * q, w = w0 + (w1 - w0) * q;
  g.save();
  g.beginPath(); g.moveTo(...V.poly[0]); V.poly.slice(1).forEach((pt) => g.lineTo(...pt)); g.closePath(); g.clip();
  g.beginPath();
  for (let i = 0; i <= 24; i++) {
    const t = -1 + (2 * i) / 24, bend = (1 - t * t) * w * 0.32, [x, y] = V.at(d + bend, w * t);
    if (i) g.lineTo(x, y); else g.moveTo(x, y);
  }
  g.globalAlpha *= a; g.strokeStyle = col(o.strokeColor || "#FFFFFF"); g.lineWidth = Math.max(1.5, 2.6 * U()); g.lineCap = "round";
  g.shadowColor = rgba(o.color, 0.9); g.shadowBlur = 6 * U(); g.stroke();
  g.restore();
}

/** Spotlight: yarı saydam ışık silindiri; bottomY sütunun o anki alt ucu (yukarıdan inerken değişir). */
export function drawSpot(g: G, o: Obj, bottomY: number, a: number, ringA: number) {
  const { rx, ry, h } = spotGeom(o), top = o.y - h, c = o.color, op = o.op != null ? o.op : 0.35;
  if (bottomY <= top + 1 || a <= 0) return;
  g.save(); g.globalAlpha *= a;
  g.beginPath(); g.moveTo(o.x - rx, top); g.lineTo(o.x - rx, bottomY);
  g.ellipse(o.x, bottomY, rx, ry, 0, Math.PI, 0, true); g.lineTo(o.x + rx, top);
  g.ellipse(o.x, top, rx, ry, 0, 0, Math.PI, true); g.closePath();
  const gr = g.createLinearGradient(0, top, 0, bottomY + ry);
  gr.addColorStop(0, rgba(c, 0)); gr.addColorStop(0.5, rgba(c, op * 0.3)); gr.addColorStop(1, rgba(c, op));
  g.fillStyle = gr; g.fill();
  const eg = g.createLinearGradient(0, top, 0, bottomY);
  eg.addColorStop(0, rgba(c, 0)); eg.addColorStop(1, rgba(c, Math.min(1, op * 2.4)));
  g.strokeStyle = eg; g.lineWidth = Math.max(1, 1.6 * U());
  g.beginPath(); g.moveTo(o.x - rx, top); g.lineTo(o.x - rx, bottomY); g.moveTo(o.x + rx, top); g.lineTo(o.x + rx, bottomY); g.stroke();
  if (ringA > 0) {
    g.globalAlpha *= ringA;
    g.beginPath(); g.ellipse(o.x, bottomY, rx, ry, 0, 0, Math.PI * 2);
    g.fillStyle = rgba(c, Math.min(1, op * 0.9)); g.fill();
    g.strokeStyle = col(c); g.lineWidth = Math.max(1.5, 3 * U()); g.stroke();
  }
  g.restore();
}

/** Halka çemberi yolu: kalibrasyonlu bağlamda saha düzleminde gerçek çemberin izdüşümü, değilse elips. */
export function ringPath(g: G, o: Obj, sx: number, rx: number, ry: number) {
  const pts = ringPts(o, sx); g.beginPath();
  if (pts) { g.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) g.lineTo(...pts[i]); g.closePath(); }
  else g.ellipse(o.x, o.y, rx * sx, ry * sx, 0, 0, Math.PI * 2);
}
export const DRAW: Record<string, (g: G, o: Obj) => void> = {
  ring(g, o) {
    const [rx, ry] = ringR(o), u = U(), c = o.color, op = ringOp(o), sw = ringSw(o) * u;
    g.save();
    const ell = (sx = 1) => ringPath(g, o, sx, rx, ry);
    if (o.style === "koyu") { ell(); g.fillStyle = `rgba(20,20,20,${op})`; g.fill(); g.strokeStyle = col(c); g.lineWidth = sw; if (sw > 0) g.stroke(); }
    else if (o.style === "ikiton") { ell(); g.strokeStyle = col(c); g.lineWidth = sw; if (sw > 0) g.stroke(); ell(0.84); g.fillStyle = `rgba(255,255,255,${op})`; g.fill(); g.strokeStyle = "#fff"; g.lineWidth = Math.max(1, sw * 0.33); g.stroke(); }
    else { ell(); g.fillStyle = rgba(c, op); g.fill(); g.strokeStyle = col(c); g.lineWidth = sw; if (sw > 0) g.stroke(); }
    g.restore();
  },
  area(g, o) {
    if (o.pts.length < 2) return;
    g.save(); g.beginPath(); g.moveTo(...(o.pts[0] as Pt)); (o.pts as Pt[]).slice(1).forEach((p) => g.lineTo(...p)); g.closePath();
    if (o.pts.length >= 3) { g.fillStyle = o.pattern === "tarali" ? hatchPattern(g, o.color, o.op) : rgba(o.color, o.op); g.fill(); }
    if (o.edge || o.pts.length < 3) { g.lineJoin = "round"; g.strokeStyle = col(o.edgeColor); g.lineWidth = o.ew * U(); g.stroke(); }
    g.restore();
    if (o.meas && o.pts.length >= 3) drawAreaMeasure(g, o);
  },
  arrow(g, o) {
    const u = U(), w = o.w * u, head = w * 4.2, c = arrowCtrl(o);
    let tEnd = 1;
    if (o.head) { while (tEnd > 0 && dist(qpt(o.a, c, o.b, tEnd), o.b) < head * 0.7) tEnd -= 0.004; }
    const end = qpt(o.a, c, o.b, tEnd), cc = [o.a[0] + (c[0] - o.a[0]) * tEnd, o.a[1] + (c[1] - o.a[1]) * tEnd];
    g.save(); g.strokeStyle = col(o.color); g.fillStyle = col(o.color); g.lineWidth = w; g.lineCap = "round";
    if (o.dashed) g.setLineDash([w * 3, w * 2.6]);
    g.beginPath(); g.moveTo(...(o.a as Pt)); g.quadraticCurveTo(cc[0], cc[1], end[0], end[1]); g.stroke(); g.setLineDash([]);
    if (o.head && dist(o.a, o.b) > head) {
      const pv = qpt(o.a, c, o.b, Math.max(0, tEnd - 0.02)), an = Math.atan2(o.b[1] - pv[1], o.b[0] - pv[0]);
      const R = (x: number, y: number): Pt => [o.b[0] + x * Math.cos(an) - y * Math.sin(an), o.b[1] + x * Math.sin(an) + y * Math.cos(an)];
      g.beginPath(); g.moveTo(...R(0, 0)); g.lineTo(...R(-head, head * 0.5)); g.lineTo(...R(-head * 0.78, 0)); g.lineTo(...R(-head, -head * 0.5)); g.closePath(); g.fill();
    }
    g.restore();
  },
  link(g, o) {
    const a = endPt(o.from), b = endPt(o.to); if (!a || !b) return; const u = U();
    g.save(); g.strokeStyle = col(o.color); g.lineWidth = o.w * u; g.lineCap = "round";
    if (o.dashed) g.setLineDash([o.w * u * 3, o.w * u * 2.4]);
    g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); g.restore();
  },
  label(g, o) {
    const [x, y] = labelPos(o), fs = o.size * U(), pad = fs * 0.35;
    g.save(); g.font = fontStr(o.font, fs, false); g.textBaseline = "alphabetic";
    const tw = g.measureText(o.text || " ").width;
    if (o.style === "underline") {
      g.strokeStyle = col(o.color); g.lineWidth = Math.max(1, fs * 0.09); g.lineCap = "round"; g.lineJoin = "round";
      g.beginPath();
      if (o.anchor != null && byId(o.anchor)) { const r = byId(o.anchor)!, [, ry] = ringR(r); g.moveTo(r.x, r.y - ry * 0.7); g.lineTo(x, y); }
      else { g.moveTo(x - fs * 0.5, y + fs * 0.45); g.lineTo(x, y); }
      g.lineTo(x + tw + pad * 2, y); g.stroke();
      g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = fs * 0.25;
      g.fillStyle = col(o.color); g.fillText(o.text, x + pad, y - fs * 0.28);
      bbox.set(o.id, [x - fs * 0.5, y - fs * 1.2, x + tw + pad * 2, y + fs * 0.5]);
    } else {
      const bw = tw + pad * 3, bh = fs * 1.55;
      g.fillStyle = rgba(o.boxColor, 0.92); g.beginPath(); g.roundRect(x, y - bh, bw, bh, fs * 0.28); g.fill();
      g.fillStyle = col(o.color); g.textAlign = "center"; g.fillText(o.text, x + bw / 2, y - bh * 0.3);
      bbox.set(o.id, [x, y - bh, x + bw, y]);
    }
    g.restore();
  },
  text(g, o) {
    const fs = o.size * U(), lines = ((o.text as string) || " ").split("\n"), lh = fs * 1.15;
    g.save(); g.font = fontStr(o.font, fs, o.bold); g.textBaseline = "top";
    const tw = Math.max(...lines.map((l) => g.measureText(l).width)), pad = fs * 0.3;
    if (o.bg) { g.fillStyle = rgba(o.bgColor, 0.9); g.beginPath(); g.roundRect(o.x - pad, o.y - pad * 0.7, tw + pad * 2, lh * lines.length + pad * 1.1, fs * 0.2); g.fill(); }
    else { g.shadowColor = "rgba(0,0,0,.6)"; g.shadowBlur = fs * 0.18; }
    g.fillStyle = col(o.color); lines.forEach((l, i) => g.fillText(l, o.x, o.y + i * lh));
    bbox.set(o.id, [o.x - pad, o.y - pad, o.x + tw + pad, o.y + lh * lines.length + pad * 0.5]);
    g.restore();
  },
  shape(g, o) {
    if (o.kind === "vision") {
      const V = visionGeom(o);
      g.save(); g.beginPath(); g.moveTo(...V.poly[0]); V.poly.slice(1).forEach((p) => g.lineTo(...p)); g.closePath();
      const gr = g.createLinearGradient(o.p1[0], o.p1[1], o.p2[0] + V.u[0] * V.w1 * 0.35, o.p2[1] + V.u[1] * V.w1 * 0.35);
      gr.addColorStop(0, rgba(o.color, Math.min(1, o.op * 1.6))); gr.addColorStop(1, rgba(o.color, o.op * 0.25));
      g.fillStyle = gr; g.fill();
      if (o.stroke) {
        const gs = g.createLinearGradient(o.p1[0], o.p1[1], o.p2[0], o.p2[1]);
        gs.addColorStop(0, rgba(o.strokeColor, 0.95)); gs.addColorStop(1, rgba(o.strokeColor, 0.35));
        g.strokeStyle = gs; g.lineWidth = o.sw * U(); g.lineJoin = "round"; g.stroke();
      }
      g.restore();
      if (o.scan && !o._live) { scanWave(g, o, 0.42, 0.55); scanWave(g, o, 0.72, 0.4); }
      return;
    }
    const x = Math.min(o.p1[0], o.p2[0]), y = Math.min(o.p1[1], o.p2[1]), w = Math.abs(o.p2[0] - o.p1[0]), h = Math.abs(o.p2[1] - o.p1[1]);
    const poly = shapePoly(o);
    g.save(); g.beginPath();
    if (poly) { g.moveTo(...poly[0]); poly.slice(1).forEach((q) => g.lineTo(...q)); g.closePath(); g.lineJoin = "round"; }
    else if (o.kind === "rect") g.rect(x, y, w, h); else g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    g.fillStyle = rgba(o.color, o.op); g.fill();
    if (o.stroke) { g.strokeStyle = col(o.strokeColor); g.lineWidth = o.sw * U(); g.stroke(); }
    g.restore();
  },
  spot(g, o) { drawSpot(g, o, o.y, 1, 1); },
  pen(g, o) {
    if (o.pts.length < 2) return;
    const pts = o.pts as Pt[];
    g.save(); g.strokeStyle = col(o.color); g.lineWidth = o.w * U(); g.lineCap = "round"; g.lineJoin = "round";
    g.beginPath(); g.moveTo(...pts[0]);
    for (let i = 1; i < pts.length - 1; i++) { const m = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]; g.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]); }
    g.lineTo(...pts[pts.length - 1]); g.stroke(); g.restore();
  },
};
DRAW.dist = drawDist; DRAW.angle = drawAngle; DRAW.lens = drawLens; DRAW.grid = drawGrid;
