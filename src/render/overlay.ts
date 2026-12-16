import { S } from "../core/state";
import { U } from "../core/units";
import { K } from "../core/canvas";
import { arrowPts, centroid, dist, inside, polyDist, qpt, ringR, ringRm, segDist, shapePoly, spotGeom, SPOT_RM, visionGeom, pmOn } from "../core/geometry";
import { setCalTime, toImage, toPitch } from "../core/calib";
import { drawCalibOverlay } from "./calib-overlay";
import { byId, endPt, isAreaTool, isVisibleNow, sel, selected } from "../core/model";
import { applyKeyframes } from "../core/track";
import { curTime } from "../video/element";
import type { Handle, Obj, Pt } from "../core/types";
import { bbox } from "./draw";
import { drawRangeLayer, drawScene } from "./motion";
import { buildLayers, buildProps } from "../ui/panel";
import { updateButtons } from "../core/history";

// ---- tutamaçlar ve sınırlar ----
export function handlesOf(o: Obj | null | undefined): Handle[] {
  const H: Handle[] = []; if (!o) return H;
  const sizeHandle = (rm: number): Pt => {   // saha düzleminde yarıçap tutamacı: merkezin yanında rm metre
    const [rx] = ringR(o); if (!pmOn(o)) return [o.x + rx, o.y];
    const C = toPitch([o.x, o.y]), q = C && toImage([C[0] + rm, C[1]]); return q || [o.x + rx, o.y];
  };
  if (o.type === "ring") H.push({ k: "size", p: sizeHandle(ringRm(o)) });
  if (o.type === "spot") { const { h } = spotGeom(o); H.push({ k: "size", p: sizeHandle(o.rm != null ? o.rm : SPOT_RM) }, { k: "sh", p: [o.x, o.y - h], mid: true }); }
  if (o.type === "dist") H.push({ k: "a", p: o.a }, { k: "b", p: o.b });
  if (o.type === "angle") H.push({ k: "aa", p: o.a }, { k: "av", p: o.v }, { k: "ab", p: o.b });
  if (o.type === "lens") H.push({ k: "lr", p: [o.x + o.size * U(), o.y] });
  if (o.type === "arrow") { H.push({ k: "a", p: o.a }, { k: "b", p: o.b }); if (o.curved) H.push({ k: "c", p: qpt(o.a, o.c, o.b, 0.5), mid: true }); }
  if (o.type === "link") { if (typeof o.from !== "number") H.push({ k: "from", p: o.from }); if (typeof o.to !== "number") H.push({ k: "to", p: o.to }); }
  if (o.type === "shape") { H.push({ k: "p1", p: o.p1 }, { k: "p2", p: o.p2 }); if (o.kind === "vision") H.push({ k: "bw", p: visionGeom(o).handle, mid: true }); }
  if (o.type === "area") {
    (o.pts as Pt[]).forEach((p, i) => H.push({ k: "v", i, p }));
    const n = o.pts.length, lim = n >= 3 ? n : n - 1;
    for (let i = 0; i < lim; i++) { const p = o.pts[i], q = o.pts[(i + 1) % n]; H.push({ k: "m", i, p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], plus: true }); }
    if (n >= 3) H.push({ k: "move", p: centroid(o.pts), cross: true });
  }
  return H;
}
export function boundsOf(o: Obj): [number, number, number, number] | null {
  if (bbox.has(o.id) && (o.type === "label" || o.type === "text")) return bbox.get(o.id)!;
  let pts: Pt[] = [];
  if (o.type === "ring") { const [rx, ry] = ringR(o); pts = [[o.x - rx, o.y - ry], [o.x + rx, o.y + ry]]; }
  else if (o.type === "spot") { const { rx, ry, h } = spotGeom(o); pts = [[o.x - rx, o.y - h - ry], [o.x + rx, o.y + ry]]; }
  else if (o.type === "area" || o.type === "pen") pts = o.pts;
  else if (o.type === "arrow") pts = arrowPts(o, 20);
  else if (o.type === "link") pts = [endPt(o.from), endPt(o.to)].filter(Boolean) as Pt[];
  else if (o.type === "shape") pts = o.kind === "vision" ? visionGeom(o).poly : shapePoly(o) || [o.p1, o.p2];
  else if (o.type === "dist") pts = [o.a, o.b];
  else if (o.type === "angle") pts = [o.a, o.v, o.b];
  else if (o.type === "lens") { const r = o.size * U(); pts = [[o.x - r, o.y - r], [o.x + r, o.y + r]]; }
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
function drawSelection() {
  const ctx = S.ctx, k = K();
  selected().forEach((o) => {
    const b = boundsOf(o); if (!b) return;
    ctx.save(); ctx.setLineDash([6 * k, 4 * k]); ctx.strokeStyle = "rgba(46,196,198,.9)"; ctx.lineWidth = 1.5 * k;
    ctx.strokeRect(b[0] - 6 * k, b[1] - 6 * k, b[2] - b[0] + 12 * k, b[3] - b[1] + 12 * k); ctx.restore();
  });
  const o = sel(); if (!o) return;
  handlesOf(o).forEach((h) => {
    ctx.save();
    if (h.plus) {
      ctx.fillStyle = "rgba(13,20,17,.8)"; ctx.beginPath(); ctx.arc(...h.p, 7 * k, 0, 7); ctx.fill();
      ctx.strokeStyle = "#2ec4c6"; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.moveTo(h.p[0] - 4 * k, h.p[1]); ctx.lineTo(h.p[0] + 4 * k, h.p[1]); ctx.moveTo(h.p[0], h.p[1] - 4 * k); ctx.lineTo(h.p[0], h.p[1] + 4 * k); ctx.stroke();
    } else if (h.cross) {
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 2.5 * k; ctx.beginPath(); ctx.moveTo(h.p[0] - 11 * k, h.p[1]); ctx.lineTo(h.p[0] + 11 * k, h.p[1]); ctx.moveTo(h.p[0], h.p[1] - 11 * k); ctx.lineTo(h.p[0], h.p[1] + 11 * k); ctx.stroke();
      ctx.beginPath(); ctx.arc(...h.p, 15 * k, 0, 7); ctx.stroke();
    } else {
      const on = h.k === "v" && h.i === S.selV;
      ctx.beginPath(); ctx.arc(...h.p, (on ? 8.5 : h.mid ? 6 : 7) * k, 0, 7);
      ctx.fillStyle = on || h.mid ? "#2ec4c6" : "#fff"; ctx.fill(); ctx.strokeStyle = "#0d1411"; ctx.lineWidth = 2 * k; ctx.stroke();
    }
    ctx.restore();
  });
}

// ---- ana render ----
export function render() {
  const ctx = S.ctx, cv = S.cv;
  bbox.clear(); setCalTime(S.videoMode ? curTime() : 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (S.videoMode) {
    const t = curTime();
    applyKeyframes(S.rangeObjs, t);                                         // anahtar kareli çizimler t anındaki konumlarına gelir
    if (S.activeStop) {                                                     // durağın arkasında o ana ait aralık çizimleri (düzenlenmez)
      if (S.img) ctx.drawImage(S.img, 0, 0, cv.width, cv.height);
      drawRangeLayer(ctx, t, { animate: false, mask: S.maskCanvas });
      drawScene(ctx, false);
    } else {
      for (const id of [...S.selIds]) { const o = byId(id); if (!o || !isVisibleNow(o)) S.selIds.delete(id); }   // zaman değişince görünmeyen seçim bırakılır
      drawScene(ctx, true);
    }
  } else drawScene(ctx, true);
  if (S.maskShow && S.maskPreview) ctx.drawImage(S.maskPreview, 0, 0);
  const k = K();
  const dashLine = (a: Pt, b: Pt) => { ctx.save(); ctx.setLineDash([8 * k, 6 * k]); ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); ctx.restore(); };
  if (S.tool === "link" && S.linkStart != null && S.mouse) { const a = endPt(S.linkStart); if (a) dashLine(a, S.mouse); }
  if (isAreaTool() && S.draftArea != null && S.mouse) { const d = byId(S.draftArea); if (d && d.pts.length) dashLine(d.pts[d.pts.length - 1], S.mouse); }
  if (S.tool === "calib") drawCalibOverlay(ctx);
  drawSelection();
  const drag = S.drag;
  if (drag && drag.kind === "marquee") {
    const [a, b] = [drag.start as Pt, drag.cur as Pt];
    ctx.save(); ctx.fillStyle = "rgba(46,196,198,.12)"; ctx.strokeStyle = "rgba(46,196,198,.9)"; ctx.lineWidth = 1.5 * k; ctx.setLineDash([5 * k, 4 * k]);
    ctx.fillRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])); ctx.restore();
  }
}
export function renderAll() { render(); buildProps(); buildLayers(); updateButtons(); }

// ---- isabet testi ----
export function hitObject(p: Pt): Obj | null {
  const tol = 8 * K();
  for (let i = S.objects.length - 1; i >= 0; i--) {
    const o = S.objects[i]; if (!isVisibleNow(o)) continue;
    if (o.type === "ring") { const [rx, ry] = ringR(o); if (((p[0] - o.x) / (rx + tol)) ** 2 + ((p[1] - o.y) / (ry + tol)) ** 2 <= 1) return o; }
    else if (o.type === "spot") { const { rx, ry, h } = spotGeom(o); if ((((p[0] - o.x) / (rx + tol)) ** 2 + ((p[1] - o.y) / (ry + tol)) ** 2 <= 1) || (Math.abs(p[0] - o.x) <= rx && p[1] >= o.y - h && p[1] <= o.y)) return o; }
    else if (o.type === "area") { if ((o.pts.length >= 3 && inside(o.pts, ...p)) || (o.pts.length >= 2 && polyDist(p, [...o.pts, o.pts[0]]) < tol)) return o; }
    else if (o.type === "arrow") { if (polyDist(p, arrowPts(o)) < o.w * U() + tol) return o; }
    else if (o.type === "link") { const a = endPt(o.from), b = endPt(o.to); if (a && b && segDist(p, a, b) < o.w * U() + tol) return o; }
    else if (o.type === "label" || o.type === "text") { const b = bbox.get(o.id); if (b && p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3]) return o; }
    else if (o.type === "shape" && o.kind === "vision") { const G = visionGeom(o); if (inside(G.poly, ...p) || polyDist(p, [...G.poly, G.poly[0]]) < tol) return o; }
    else if (o.type === "dist") { if (segDist(p, o.a, o.b) < (o.w || 3) * U() + tol) return o; }
    else if (o.type === "angle") { if (segDist(p, o.a, o.v) < (o.w || 3) * U() + tol || segDist(p, o.v, o.b) < (o.w || 3) * U() + tol) return o; }
    else if (o.type === "lens") { if (dist(p, [o.x, o.y]) <= o.size * U() + tol) return o; }
    else if (o.type === "grid") continue;
    else if (o.type === "shape" && shapePoly(o)) { const sp = shapePoly(o)!; if (inside(sp, ...p) || polyDist(p, [...sp, sp[0]]) < tol) return o; }
    else if (o.type === "shape") { const b = boundsOf(o)!; if (p[0] >= b[0] - tol && p[0] <= b[2] + tol && p[1] >= b[1] - tol && p[1] <= b[3] + tol) return o; }
    else if (o.type === "pen") { if (o.pts.length > 1 && polyDist(p, o.pts) < o.w * U() + tol) return o; }
  }
  return null;
}
export function hitHandle(p: Pt): Handle | null {
  const o = sel(); if (!o) return null; const k = K(), hs = handlesOf(o);
  for (const h of hs) if (!h.plus && !h.cross && dist(p, h.p) <= 11 * k) return h;
  for (const h of hs) if (h.plus && dist(p, h.p) <= 10 * k) return h;
  for (const h of hs) if (h.cross && dist(p, h.p) <= 17 * k) return h;
  return null;
}
export const hitRing = (p: Pt): Obj | null => {
  for (let i = S.objects.length - 1; i >= 0; i--) {
    const o = S.objects[i]; if (o.type !== "ring" || !isVisibleNow(o)) continue;
    const [rx, ry] = ringR(o); if (((p[0] - o.x) / (rx + 6 * K())) ** 2 + ((p[1] - o.y) / (ry + 6 * K())) ** 2 <= 1) return o;
  }
  return null;
};
