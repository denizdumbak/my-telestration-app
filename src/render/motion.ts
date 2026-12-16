import { S } from "../core/state";
import { U } from "../core/units";
import { MDUR } from "../core/constants";
import { col, rgba } from "../core/color";
import { arrowCtrl, dist, lerpP, qpt, ringR, spotGeom, visionGeom } from "../core/geometry";
import { byId, endPt, isGround, isVisibleNow, labelPos, ringOp, ringSw } from "../core/model";
import { applyKeyframes } from "../core/track";
import { rangeProgress, visibleRange } from "../core/range";
import { getFrameMask } from "./frame-mask";
import { video } from "../video/element";
import type { Obj, Pt } from "../core/types";
import { DRAW, drawSpot, fontStr, G, hatchPattern, scanWave } from "./draw";
import { easeInOut, easeOut, phase } from "./easing";

// ---- motion graphics: video duraklarındaki girişler ----
// p: 0..1 giriş ilerlemesi; 1'den büyükse öğe tamamen gelmiştir (durakta bekleme animasyonu için)
function ripple(g: G, x: number, y: number, rx: number, ry: number, r: number, color: string, lw: number) {
  if (r <= 0 || r >= 1) return;
  const k = 1 + 0.7 * easeOut(r);
  g.save(); g.globalAlpha *= 0.7 * (1 - r);
  g.beginPath(); g.ellipse(x, y, rx * k, ry * k, 0, 0, Math.PI * 2);
  g.strokeStyle = color; g.lineWidth = lw; g.stroke(); g.restore();
}
/** Halka: kenarı saat yönünde kendini çizer, dolgu yavaşça gelir, oturunca dışa doğru dalga yayar. */
function ringMotion(g: G, o: Obj, p: number) {
  const [rx0, ry0] = ringR(o), u = U(), c = col(o.color), op = ringOp(o), sw = ringSw(o) * u;
  const sc = 0.82 + 0.18 * easeOut(phase(p, 0, 0.6)), rx = rx0 * sc, ry = ry0 * sc;
  const sweep = easeInOut(phase(p, 0, 0.6)), fa = easeOut(phase(p, 0.3, 0.85));
  const inner = o.style === "ikiton" ? 0.84 : 1;
  g.save();
  if (fa > 0) {
    g.beginPath(); g.ellipse(o.x, o.y, rx * inner, ry * inner, 0, 0, Math.PI * 2);
    g.fillStyle = o.style === "koyu" ? `rgba(20,20,20,${op * fa})` : o.style === "ikiton" ? `rgba(255,255,255,${op * fa})` : rgba(o.color, op * fa);
    g.fill();
  }
  if (sw > 0 && sweep > 0) {
    const a0 = -Math.PI / 2;
    g.beginPath(); g.ellipse(o.x, o.y, rx, ry, 0, a0, a0 + Math.PI * 2 * sweep);
    g.strokeStyle = c; g.lineWidth = sw; g.lineCap = "round"; g.stroke();
  }
  if (o.style === "ikiton" && fa > 0) {
    g.globalAlpha *= fa; g.beginPath(); g.ellipse(o.x, o.y, rx * 0.84, ry * 0.84, 0, 0, Math.PI * 2);
    g.strokeStyle = "#fff"; g.lineWidth = Math.max(1, sw * 0.33); g.stroke();
  }
  g.restore();
  ripple(g, o.x, o.y, rx0, ry0, phase(p, 0.5, 1), c, Math.max(1.5 * u, sw * 0.8));
}
function ringIdle(g: G, o: Obj, t: number) {   // durakta beklerken hafif nabız
  const q = (t % 2) / 2; if (q >= 0.75) return;
  const [rx, ry] = ringR(o); ripple(g, o.x, o.y, rx, ry, q / 0.75, col(o.color), Math.max(1.2 * U(), ringSw(o) * U() * 0.6));
}
/** İsim etiketi: bağlantı çizgisi uzar, alt çizgi açılır, yazı soldan açılarak yukarı kayar. */
function labelMotion(g: G, o: Obj, p: number) {
  const [x, y] = labelPos(o), fs = o.size * U(), pad = fs * 0.35, c = col(o.color);
  g.save(); g.font = fontStr(o.font, fs, false); g.textBaseline = "alphabetic";
  const tw = g.measureText(o.text || " ").width;
  if (o.style === "underline") {
    const anc = o.anchor != null ? byId(o.anchor) : null;
    const s0: Pt = anc ? [anc.x, anc.y - ringR(anc)[1] * 0.7] : [x - fs * 0.5, y + fs * 0.45];
    const l1 = easeInOut(phase(p, 0, 0.35)), l2 = easeInOut(phase(p, 0.3, 0.7)), tx = easeOut(phase(p, 0.45, 1));
    g.strokeStyle = c; g.lineWidth = Math.max(1, fs * 0.09); g.lineCap = "round"; g.lineJoin = "round";
    g.beginPath(); g.moveTo(...s0); g.lineTo(...lerpP(s0, [x, y], l1));
    if (l1 >= 1 && l2 > 0) g.lineTo(x + (tw + pad * 2) * l2, y);
    g.stroke();
    if (tx > 0) {
      g.beginPath(); g.rect(x, y - fs * 1.6, (tw + pad * 2) * tx + 2, fs * 1.6); g.clip();
      g.globalAlpha *= tx; g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = fs * 0.25; g.fillStyle = c;
      g.fillText(o.text, x + pad, y - fs * 0.28 + (1 - tx) * fs * 0.6);
    }
  } else {
    const bw = tw + pad * 3, bh = fs * 1.55, w = easeInOut(phase(p, 0, 0.5)), tx = easeOut(phase(p, 0.35, 0.95));
    if (w > 0) { g.fillStyle = rgba(o.boxColor, 0.92); g.beginPath(); g.roundRect(x, y - bh, Math.max(fs * 0.6, bw * w), bh, fs * 0.28); g.fill(); }
    if (tx > 0) {
      g.beginPath(); g.rect(x, y - bh, bw * w, bh); g.clip();
      g.globalAlpha *= tx; g.fillStyle = c; g.textAlign = "center"; g.fillText(o.text, x + bw / 2, y - bh * 0.3 + (1 - tx) * fs * 0.5);
    }
  }
  g.restore();
}
/** Alan: kenar çizgisi köşeden köşeye çizilir, dolgu arkasından yavaşça gelir. */
function areaMotion(g: G, o: Obj, p: number) {
  if (o.pts.length < 3) { DRAW.area(g, o); return; }
  const pts = o.pts as Pt[];
  const e1 = easeInOut(phase(p, 0, 0.65)), f = easeOut(phase(p, 0.3, 1));
  const ring = [...pts, pts[0]]; let L = 0; for (let i = 1; i < ring.length; i++) L += dist(ring[i - 1], ring[i]);
  g.save(); g.beginPath(); g.moveTo(...pts[0]); pts.slice(1).forEach((q) => g.lineTo(...q)); g.closePath();
  if (f > 0) { g.save(); g.globalAlpha *= f; g.fillStyle = o.pattern === "tarali" ? hatchPattern(g, o.color, o.op) : rgba(o.color, o.op); g.fill(); g.restore(); }
  if (o.edge && e1 > 0) { g.setLineDash([L * e1, L + 1]); g.lineJoin = "round"; g.lineCap = "round"; g.strokeStyle = col(o.edgeColor); g.lineWidth = o.ew * U(); g.stroke(); }
  g.restore();
}
function spotMotion(g: G, o: Obj, p: number) {   // yukarıdan iner, ayağa oturunca zeminde halka ve dalga
  const { rx, ry, h } = spotGeom(o), top = o.y - h;
  const d = easeInOut(phase(p, 0, 0.65)), bottom = top + (o.y - top) * Math.max(0.03, d);
  drawSpot(g, o, bottom, easeOut(phase(p, 0, 0.3)), easeOut(phase(p, 0.55, 0.8)));
  ripple(g, o.x, o.y, rx, ry, phase(p, 0.6, 1), col(o.color), Math.max(1.5, 2.5 * U()));
}
function spotIdle(g: G, o: Obj, t: number) {
  const q = (t % 2.4) / 2.4; if (q >= 0.7) return;
  const { rx, ry } = spotGeom(o); ripple(g, o.x, o.y, rx, ry, q / 0.7, col(o.color), Math.max(1.2, 2 * U()));
}
function scanIdle(g: G, o: Obj, t: number) {   // durak boyunca ardı ardına iki dalga
  const per = 1.6;
  for (let k = 0; k < 2; k++) {
    const q = ((t / per) + k / 2) % 1, fadeIn = Math.min(1, t / 0.4);
    scanWave(g, o, q, 0.85 * fadeIn * Math.min(1, q / 0.12) * (1 - q));
  }
}

export const isVision = (o: Obj) => o.type === "shape" && o.kind === "vision";

export function drawObj(g: G, o: Obj, p: number, live: boolean) {
  if (p <= 0) return;
  if (p >= 1) {
    const vis = isVision(o);
    DRAW[o.type](g, live && vis ? { ...o, _live: true } : o);
    if (live) { const t = (p - 1) * MDUR; if (o.type === "ring") ringIdle(g, o, t); else if (o.type === "spot") spotIdle(g, o, t); else if (vis && o.scan) scanIdle(g, o, t); }
    return;
  }
  g.save();
  switch (o.type) {
    case "ring": ringMotion(g, o, p); break;
    case "label": labelMotion(g, o, p); break;
    case "area": areaMotion(g, o, p); break;
    case "spot": spotMotion(g, o, p); break;
    case "arrow": { const e = easeInOut(p), c = arrowCtrl(o); DRAW.arrow(g, { ...o, curved: true, c: lerpP(o.a, c, e), b: qpt(o.a, c, o.b, e) }); break; }
    case "link": { const e = easeInOut(p), a = endPt(o.from), b = endPt(o.to); if (a && b) DRAW.link(g, { ...o, from: a, to: lerpP(a, b, e) }); break; }
    case "pen": { const e = easeInOut(p); DRAW.pen(g, { ...o, pts: o.pts.slice(0, Math.max(2, Math.ceil(o.pts.length * e))) }); break; }
    case "text": { const e = easeOut(p); g.globalAlpha *= e; DRAW.text(g, { ...o, y: o.y + (1 - e) * o.size * U() * 0.6 }); break; }
    case "shape": {
      if (o.kind === "vision") {   // oyuncudan baktığı yere doğru uzar, ucu genişleyerek açılır
        const e = easeInOut(phase(p, 0, 0.8)), wk = 0.35 + 0.65 * easeOut(phase(p, 0.2, 1));
        g.globalAlpha *= Math.min(1, p * 2.5);
        DRAW.shape(g, { ...o, _live: true, p2: lerpP(o.p1, o.p2, Math.max(0.04, e)), bw: (o.bw != null ? o.bw : 34) * wk });
      } else {
        const e = easeOut(p), k = 0.8 + 0.2 * e, cx = (o.p1[0] + o.p2[0]) / 2, cy = (o.p1[1] + o.p2[1]) / 2, sp = (q: Pt): Pt => [cx + (q[0] - cx) * k, cy + (q[1] - cy) * k];
        g.globalAlpha *= e; DRAW.shape(g, { ...o, p1: sp(o.p1), p2: sp(o.p2) });
      }
      break;
    }
    default: g.globalAlpha *= easeOut(p); DRAW[o.type](g, o);
  }
  g.restore();
}

const layer = document.createElement("canvas"), lctx = layer.getContext("2d")!;
export interface SceneOpt {
  prog?: Map<number, number>; alpha?: number;
  /** Çizilecek liste; verilmezse S.objects içinde şu an görünenler. */
  objects?: Obj[];
  /** Çim maskesi; verilmezse durak/görüntü maskesi (S.maskCanvas), video modunda durak dışındaysa o karenin düşük çözünürlüklü maskesi. null: maskesiz. */
  mask?: HTMLCanvasElement | null;
}
/** Yer çizimlerinin (tuval pikseli) kapladığı dikdörtgen: [x, y, w, h]. Tanımadığımız bir tür varsa null (tam kare). */
function groundBounds(list: Obj[]): [number, number, number, number] | null {
  const u = U(), W = S.cv.width, H = S.cv.height;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x: number, y: number, r: number) => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); };
  for (const o of list) {
    const pad = 14 * u;
    if (o.type === "ring") { const [rx] = ringR(o); add(o.x, o.y, rx * 1.8 + ringSw(o) * u + pad); }
    else if (o.type === "area") { const w = (o.ew || 0) * u + pad; (o.pts as Pt[]).forEach((p) => add(p[0], p[1], w)); }
    else if (o.type === "link") { const a = endPt(o.from), b = endPt(o.to); if (!a || !b) continue; add(a[0], a[1], pad + o.w * u); add(b[0], b[1], pad + o.w * u); }
    else if (o.type === "shape" && o.kind === "vision") visionGeom(o).poly.forEach((p) => add(p[0], p[1], pad + 8 * u));
    else if (o.type === "shape") { const w = (o.sw || 0) * u + pad; add(o.p1[0], o.p1[1], w); add(o.p2[0], o.p2[1], w); }
    else if (o.type === "pen") (o.pts as Pt[]).forEach((p) => add(p[0], p[1], pad + o.w * u));
    else return null;
  }
  if (!isFinite(x0)) return [0, 0, 1, 1];
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(H, Math.ceil(y1));
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : [0, 0, 1, 1];
}

/** Yerdekiler çim maskesiyle kesilir (oyuncular üstte kalır), üsttekiler en üste çizilir. */
export function drawScene(g: G, withImage: boolean, opt: SceneOpt = {}) {
  if (withImage && S.img) g.drawImage(S.img, 0, 0, S.cv.width, S.cv.height);
  const prog = opt.prog, pv = (o: Obj) => (prog ? (prog.has(o.id) ? prog.get(o.id)! : 1) : 1), live = !!prog;
  const alpha = opt.alpha != null ? opt.alpha : 1;
  if (alpha <= 0) return;
  const all = opt.objects || S.objects.filter(isVisibleNow);
  const ground = all.filter(isGround), top = all.filter((o) => !isGround(o));
  let mask: HTMLCanvasElement | null = null;
  if (S.keyOn && ground.length) {
    if (opt.mask !== undefined) mask = opt.mask;
    else if (S.maskCanvas) mask = S.maskCanvas;
    else if (S.videoMode && !S.activeStop) mask = getFrameMask("p" + video.currentTime.toFixed(3));
  }
  if (mask) {
    if (layer.width !== S.cv.width || layer.height !== S.cv.height) { layer.width = S.cv.width; layer.height = S.cv.height; }
    // Yalnızca yer çizimlerinin kapladığı dikdörtgen temizlenir, maskelenir ve birleştirilir (1080p'de tam kare işlemlerinden çok ucuz)
    const [bx, by, bw, bh] = groundBounds(ground) || [0, 0, layer.width, layer.height];
    lctx.globalCompositeOperation = "source-over"; lctx.clearRect(bx, by, bw, bh);
    ground.forEach((o) => drawObj(lctx, o, pv(o), live));
    lctx.save(); lctx.beginPath(); lctx.rect(bx, by, bw, bh); lctx.clip();
    lctx.globalCompositeOperation = "destination-in";
    const mx = mask.width / layer.width, my = mask.height / layer.height;
    lctx.drawImage(mask, bx * mx, by * my, bw * mx, bh * my, bx, by, bw, bh);
    lctx.restore();
    g.save(); g.globalAlpha = alpha; g.drawImage(layer, bx, by, bw, bh, bx, by, bw, bh); g.restore();
  } else { g.save(); g.globalAlpha = alpha; ground.forEach((o) => drawObj(g, o, pv(o), live)); g.restore(); }
  g.save(); g.globalAlpha = alpha; top.forEach((o) => drawObj(g, o, pv(o), live)); g.restore();
}

/** Aralık çizimlerini t anında g üzerine çizer (zemin görüntüsü zaten çizilmiştir): anahtar kareler uygulanır, giriş/çıkış motion'u çalışır.
 *  animate=false: yerleşmiş hâli (düzenleme); extraT: dondurulmuş karede girişin ilerlemesi için geçen süre (çıkış hesaplanmaz).
 *  maskKey: kare maskesi önbellek anahtarı; mask verilirse (durak karesi) o kullanılır. */
export function drawRangeLayer(g: G, t: number, opt: { animate: boolean; maskKey?: string; mask?: HTMLCanvasElement | null; frozenEl?: number }) {
  if (!S.rangeObjs.length) return false;
  applyKeyframes(S.rangeObjs, t);
  const objs = visibleRange(S.rangeObjs, t); if (!objs.length) return false;
  const prog = new Map<number, number>();
  objs.forEach((o) => prog.set(o.id, opt.frozenEl != null ? rangeProgress(o, t + opt.frozenEl, opt.animate, true) : rangeProgress(o, t, opt.animate)));
  const mask = opt.mask !== undefined ? opt.mask : S.keyOn && objs.some(isGround) ? getFrameMask(opt.maskKey || "p" + t.toFixed(3)) : null;
  drawScene(g, false, { objects: objs, prog, mask });
  return true;
}
