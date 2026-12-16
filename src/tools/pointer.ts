import { S } from "../core/state";
import { defaults } from "../core/constants";
import { K, clampPt, toImg } from "../core/canvas";
import { U } from "../core/units";
import { dist, ringR } from "../core/geometry";
import { add, byId, clone, finishArea, isAreaTool, isVisibleNow, removeObj, sel, select, translateSelection } from "../core/model";
import { pmOn, visionGeom as visionG } from "../core/geometry";
import { toPitch } from "../core/calib";
import { calibDown, calibMove, calibUp } from "./calib-tool";
import { angleClick, angleMove } from "./measure-tools";
import { toast } from "../ui/toast";
import { hasCal } from "../core/calib";
import { snap } from "../core/history";
import { boundsOf, hitHandle, hitObject, hitRing, render, renderAll } from "../render/overlay";
import { resetPropSnap } from "../ui/panel";
import { showTab } from "../ui/layout";
import { $ } from "../ui/dom";
import { setTool } from "./toolbar";
import { addStop, enterStop, exitStop } from "../video/stops";
import { trackBegin, trackCommit } from "./track-edit";
import { stopEngine } from "../video/engine";
import type { Pt } from "../core/types";

function focusText() {
  showTab("props");
  const f = () => { const t = $("textInput") as HTMLTextAreaElement | null; if (t) { t.focus(); t.select(); } };
  f(); requestAnimationFrame(f);
}

/** Çizim başlamadan önce video bağlamını hazırlar: oynuyorsa durdurur, durak/aralık türüne göre durak açar ya da kapatır. false: çizilecek bir şey yok (seç aracı, boş sahne). */
export function ensureDrawContext(): boolean {
  if (!S.videoMode) return true;
  if (S.engine) {   // oynarken çizime başlanırsa video o karede durur ve çizim oraya eklenir
    if (S.tool === "select") return false;
    const fz = S.engine.frozen && S.engine.frozen.stop;
    stopEngine();
    if (fz && S.drawKind === "stop") enterStop(fz);
  }
  // Yeni çizimin türünü "Çizim: Durak / Aralık" seçimi belirler. Aralık: durak dışında, oynarken ekranda kalan çizim
  if (S.tool !== "select" && S.drawKind === "range" && S.activeStop) exitStop();
  if (!S.activeStop) {
    if (S.tool === "select") { if (!S.rangeObjs.length) return false; }
    else if (S.drawKind === "stop") addStop();
  }
  return true;
}

function onPointerDown(e: PointerEvent) {
  if (e.button === 2) return;
  const cv = S.cv, p = toImg(e), additive = e.ctrlKey || e.metaKey || e.shiftKey;
  if (S.tool === "calib") { if (S.engine) stopEngine(); cv.setPointerCapture(e.pointerId); calibDown(p); return; }   // kalibrasyon duraklar oluşturmaz
  if (!ensureDrawContext()) return;
  cv.setPointerCapture(e.pointerId);
  resetPropSnap();

  if (isAreaTool() && S.draftArea != null) {
    const d = byId(S.draftArea);
    if (d && d.pts.length >= 3 && dist(p, d.pts[0]) <= 12 * K()) { finishArea(); select(d.id); setTool("select"); return; }
  }
  const h = !additive && hitHandle(p);
  if (h && (S.tool === "select" || (isAreaTool() && sel() && sel()!.id === S.draftArea))) {
    snap(); const o = sel()!;
    if (h.k === "m") { o.pts.splice(h.i! + 1, 0, p); S.selV = h.i! + 1; S.drag = { kind: "v", i: S.selV }; }
    else if (h.k === "v") { S.selV = h.i!; S.drag = { kind: "v", i: h.i! }; }
    else if (h.k === "move") S.drag = { kind: "move", last: p, moved: true };
    else S.drag = { kind: h.k, last: p };
    renderAll(); return;
  }

  if (S.tool === "select") {
    const o = hitObject(p);
    if (o) {
      if (additive) { select(o.id, true); renderAll(); return; }
      if (!S.selIds.has(o.id)) select(o.id);
      snap(); S.drag = { kind: "move", last: p, moved: false };
    } else {
      if (!additive) select(null);
      S.drag = { kind: "marquee", start: p, cur: p, additive };
    }
    renderAll(); return;
  }
  if (S.tool === "ring") {
    const ex = hitRing(p);
    if (ex) { select(ex.id); snap(); S.drag = { kind: "move", last: p, moved: false }; renderAll(); return; }
    snap(); const o = add("ring", { x: p[0], y: p[1] }); select(o.id); S.drag = { kind: "move", last: p, moved: true }; renderAll(); return;
  }
  if (S.tool === "spot") {
    const ex = hitObject(p);
    if (ex && ex.type === "spot") { select(ex.id); snap(); S.drag = { kind: "move", last: p, moved: false }; renderAll(); return; }
    snap(); const o = add("spot", { x: p[0], y: p[1] }); select(o.id); S.drag = { kind: "move", last: p, moved: true }; renderAll(); return;
  }
  if (isAreaTool()) {
    if (S.draftArea != null) { const d = byId(S.draftArea)!; snap(); d.pts.push(p); S.selV = d.pts.length - 1; S.drag = { kind: "v", i: S.selV }; }
    else { snap(); const o = add("area", { pts: [p], ...(S.tool === "marea" ? { meas: true, ground: false, color: "#2EC4C6", op: 0.3, edgeColor: "#FFD400" } : {}) }); S.draftArea = o.id; select(o.id); S.selV = 0; S.drag = { kind: "v", i: 0 }; }
    renderAll(); return;
  }
  if (S.tool === "arrow") { snap(); const o = add("arrow", { a: p, b: p, c: p }); select(o.id); S.drag = { kind: "create-arrow" }; renderAll(); return; }
  if (S.tool === "link") {
    const r = hitRing(p); const endp: number | Pt = r ? r.id : p;
    if (S.linkStart == null) { S.linkStart = endp; render(); return; }
    if (endp === S.linkStart) return;
    snap();
    const ls = S.linkStart;
    const ringIdx = S.objects.findIndex((x) => x.type === "ring" && (x.id === ls || x.id === endp));
    const o = add("link", { from: ls, to: endp }, ringIdx >= 0 ? ringIdx : undefined);
    select(o.id); S.linkStart = endp; renderAll(); return;
  }
  if (S.tool === "label") {
    snap(); const r = hitRing(p); let o;
    if (r) { const [rx, ry] = ringR(r); o = add("label", { anchor: r.id, dx: rx * 0.35, dy: -ry * 3.2, x: 0, y: 0 }); }
    else o = add("label", { anchor: null, x: p[0], y: p[1], dx: 0, dy: 0 });
    select(o.id); S.drag = { kind: "none", focus: true }; renderAll(); return;
  }
  if (S.tool === "text") { snap(); const o = add("text", { x: p[0], y: p[1] }); select(o.id); S.drag = { kind: "none", focus: true }; renderAll(); return; }
  if (S.tool === "shape") { snap(); const o = add("shape", { p1: p, p2: p }); select(o.id); S.drag = { kind: "p2", create: true }; renderAll(); return; }
  if (S.tool === "vision") { snap(); const o = add("shape", { ...clone(defaults.vision), p1: p, p2: p }); select(o.id); S.drag = { kind: "p2", create: true }; renderAll(); return; }
  if (S.tool === "dist") { snap(); const o = add("dist", { a: p, b: p }); select(o.id); S.drag = { kind: "create-dist" }; if (!hasCal()) toast("Kalibrasyon yok: ölçüm piksel cinsinden gösterilir. Sağ panelden Saha kalibrasyonu (C) yap"); renderAll(); return; }
  if (S.tool === "angle") { angleClick(p); return; }
  if (S.tool === "lens") {
    const ex = hitObject(p);
    if (ex && ex.type === "lens") { select(ex.id); snap(); S.drag = { kind: "move", last: p, moved: false }; renderAll(); return; }
    snap(); const o = add("lens", { x: p[0], y: p[1] }); select(o.id); S.drag = { kind: "move", last: p, moved: true }; renderAll(); return;
  }
  if (S.tool === "pen") { snap(); const o = add("pen", { pts: [p] }); select(o.id); S.drag = { kind: "pen" }; renderAll(); return; }
}

/** Konumu zamana bağlı sürüklemeler (anahtar kare üretir). */
const TRACKED = new Set(['move', 'p1', 'p2']);
function onPointerMove(e: PointerEvent) {
  const p = toImg(e); S.mouse = p;
  const drag = S.drag;
  if (!drag) {
    if (S.tool === "select") { const h = hitHandle(p); S.cv.style.cursor = h ? (h.plus ? "copy" : "grab") : hitObject(p) ? "move" : "default"; }
    if (S.tool === "angle" && angleMove(p)) return;
    if (S.tool === "calib") { calibMove(p, null); return; }
    if ((S.tool === "link" && S.linkStart != null) || (isAreaTool() && S.draftArea != null)) render();
    return;
  }
  if (drag.kind === "marquee") { drag.cur = p; render(); return; }
  if (drag.kind === "calpt") { calibMove(p, drag); return; }
  if (TRACKED.has(drag.kind) && !drag.tracked) { trackBegin(); drag.tracked = true; }   // anahtar kare: ilk hareketten önce eski konum sabitlenir
  if (drag.kind === "move") { const d = drag as { last: Pt; moved: boolean }; translateSelection(p[0] - d.last[0], p[1] - d.last[1]); d.last = p; d.moved = true; trackCommit(); render(); return; }
  const o = sel(); if (!o || drag.kind === "none") return;
  const q = clampPt(p);
  switch (drag.kind) {
    case "v": o.pts[drag.i as number] = q; break;
    case "size": {
      if (pmOn(o)) { const C = toPitch([o.x, o.y]), Q = toPitch(p); if (C && Q) o.rm = Math.max(0.3, Math.hypot(Q[0] - C[0], Q[1] - C[1])); }
      else o.size = Math.max(8, Math.abs(p[0] - o.x) / U());
      break;
    }
    case "lr": o.size = Math.max(10, dist(p, [o.x, o.y]) / U()); break;
    case "aa": o.a = q; break;
    case "av": o.v = q; break;
    case "ab": o.b = q; break;
    case "create-dist": o.b = q; break;
    case "sh": o.h = Math.max(40, (o.y - p[1]) / U()); break;
    case "a": o.a = q; break;
    case "b": o.b = q; break;
    case "c": o.c = [2 * q[0] - (o.a[0] + o.b[0]) / 2, 2 * q[1] - (o.a[1] + o.b[1]) / 2]; break;
    case "from": o.from = q; break;
    case "to": o.to = q; break;
    case "p1": o.p1 = q; break;
    case "p2": o.p2 = q; break;
    case "bw": { const G = visionG(o), across = Math.abs(G.across(p)) * 2; if (G.pm) o.bwm = Math.max(0.5, across); else o.bw = Math.max(4, across / U()); break; }
    case "create-arrow": {
      o.b = q; const m = [(o.a[0] + q[0]) / 2, (o.a[1] + q[1]) / 2], dx = q[0] - o.a[0], dy = q[1] - o.a[1];
      const s = dx >= 0 ? -1 : 1;
      o.c = [m[0] - dy * 0.25 * s, m[1] + dx * 0.25 * s]; break;
    }
    case "pen": if (dist(q, o.pts[o.pts.length - 1]) > 2 * U()) o.pts.push(q); break;
  }
  if (TRACKED.has(drag.kind)) trackCommit();
  render();
}

function endPointer() {
  const drag = S.drag;
  if (!drag) return;
  if (drag.kind === "calpt") { calibUp(); return; }
  const o = sel();
  if (drag.kind === "marquee") {
    const a = drag.start as Pt, b = drag.cur as Pt, x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    if (x1 - x0 > 4 * K() || y1 - y0 > 4 * K()) {
      S.objects.forEach((obj) => { if (!isVisibleNow(obj)) return; const bb = boundsOf(obj); if (bb && bb[0] < x1 && bb[2] > x0 && bb[1] < y1 && bb[3] > y0) S.selIds.add(obj.id); });
    }
    S.drag = null; renderAll(); return;
  }
  if (o && drag.kind === "create-arrow" && dist(o.a, o.b) < 12 * K()) { S.undoStack.pop(); removeObj(o.id); }
  if (o && drag.kind === "create-dist" && dist(o.a, o.b) < 12 * K()) { S.undoStack.pop(); removeObj(o.id); }
  if (o && drag.kind === "p2" && drag.create && dist(o.p1, o.p2) < 8 * K()) { S.undoStack.pop(); removeObj(o.id); }
  if (o && drag.kind === "pen" && o.pts.length < 2) { S.undoStack.pop(); removeObj(o.id); }
  if (drag.kind === "move" && !(drag as { moved: boolean }).moved) S.undoStack.pop();
  const wantFocus = (drag as { focus?: boolean }).focus; S.drag = null; renderAll();
  if (wantFocus) focusText();
}

function removeVertexAt(p: Pt) {
  const o = sel(); if (!o || o.type !== "area") return false;
  const i = (o.pts as Pt[]).findIndex((q) => dist(p, q) <= 11 * K()); if (i < 0) return false;
  snap(); o.pts.splice(i, 1); S.selV = -1; if (o.pts.length === 0) removeObj(o.id); renderAll(); return true;
}

export function initPointer() {
  const cv = S.cv;
  cv.addEventListener("pointerdown", onPointerDown);
  cv.addEventListener("pointermove", onPointerMove);
  cv.addEventListener("pointerup", endPointer);
  cv.addEventListener("pointercancel", endPointer);
  cv.addEventListener("pointerleave", () => { S.mouse = null; if (!S.drag) render(); });
  cv.addEventListener("dblclick", (e) => {
    const p = toImg(e);
    if (isAreaTool() && S.draftArea != null) { const id = S.draftArea; finishArea(); if (byId(id)) { select(id); setTool("select"); } return; }
    if (removeVertexAt(p)) return;
    const o = hitObject(p); if (o && (o.type === "text" || o.type === "label")) { select(o.id); renderAll(); focusText(); }
  });
  cv.addEventListener("contextmenu", (e) => { if (removeVertexAt(toImg(e))) e.preventDefault(); });
}
