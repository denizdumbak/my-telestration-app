import { S, setObjects } from "./state";
import { defaults, GROUND_DEFAULT, RING_OP } from "./constants";
import { U } from "./units";
import type { Obj, Pt } from "./types";
import { snap } from "./history";
import { curTime, video } from "../video/element";
import { DEFAULT_LEN, inRange } from "./range";
import { renderAll } from "../render/overlay";
import { cal } from "./calib";
import { RING_RM, SPOT_RM, VISION_BWM } from "./geometry";
import { toast } from "../ui/toast";

/** Çizimi bulur. Durak içindeyken aralık çizimlerine (arka plan) bağlı etiket/bağlantılar da çözülebilsin diye ikinci listeye de bakar. */
export const byId = (id: number | null | undefined) => (id == null ? undefined : S.objects.find((o) => o.id === id) || (S.videoMode ? S.rangeObjs.find((o) => o.id === id) : undefined));
/** Aralık bağlamında (durak dışı, video modu) çizimin şu an görünüp görünmediği; durak ve görüntü modunda hep görünür. */
export const rangeCtx = () => S.videoMode && !S.activeStop;
export const isVisibleNow = (o: Obj) => !rangeCtx() || inRange(o, curTime());
export const selected = () => S.objects.filter((o) => S.selIds.has(o.id));
export const isAreaTool = () => S.tool === "area" || S.tool === "marea";
export const sel = () => (S.selIds.size === 1 ? byId([...S.selIds][0]) : null);
export const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o));
export const isGround = (o: Obj) => (o.ground != null ? !!o.ground : GROUND_DEFAULT[o.type]);
export const ringOp = (o: Obj): number => (o.op != null ? o.op : RING_OP[o.style]);
export const ringSw = (o: Obj): number => (o.sw != null ? o.sw : o.style === "ikiton" ? 6 : 3);
export function endPt(e: number | Pt): Pt | null { if (typeof e === "number") { const r = byId(e); return r ? [r.x, r.y] : null; } return e; }
export function labelPos(o: Obj): Pt { if (o.anchor != null) { const r = byId(o.anchor); if (r) return [r.x + o.dx, r.y + o.dy]; } return [o.x, o.y]; }

export function add(type: Obj["type"], props: Record<string, unknown>, index?: number): Obj {
  const o = { id: S.seq++, type, ...clone(defaults[type]), ...props } as Obj;
  // Kalibrasyonlu bağlamda halka, spotlight, görüş ve zemin şekilleri saha düzleminde metre ölçüsüyle çizilir (pm = "pitch metric")
  if (cal() && (type === "ring" || type === "spot" || (type === "shape" && o.ground !== false))) {
    o.pm = 1;
    if (type === "ring" && o.rm == null) o.rm = RING_RM;
    if (type === "spot" && o.rm == null) o.rm = SPOT_RM;
    if (type === "shape" && o.kind === "vision" && o.bwm == null) o.bwm = VISION_BWM;
  }
  if (rangeCtx()) setInterval_(o, props);
  if (index == null) S.objects.push(o); else S.objects.splice(index, 0, o);
  return o;
}
/** Aralık bağlamında yeni çizime görünme aralığı verir. Halkaya bağlanan bağlantı/etiket halkanın aralığını devralır. */
function setInterval_(o: Obj, props: Record<string, unknown>) {
  const refs = [props.from, props.to, props.anchor].filter((x) => typeof x === "number").map((id) => byId(id as number)).filter((r) => r && typeof r.t0 === "number") as Obj[];
  if (refs.length) {
    o.t0 = Math.max(...refs.map((r) => r.t0)); o.t1 = Math.min(...refs.map((r) => r.t1));
    if (o.t1 - o.t0 < 0.2) { o.t0 = refs[0].t0; o.t1 = refs[0].t1; }
    return;
  }
  const dur = video.duration || 0, t = video.currentTime;
  let t1 = dur ? Math.min(dur, t + DEFAULT_LEN) : t + DEFAULT_LEN, t0 = t;
  if (t1 - t0 < 1) t0 = Math.max(0, t1 - 1);
  o.t0 = t0; o.t1 = t1;
}
export function select(id: number | null, additive?: boolean) {
  if (!additive) S.selIds = new Set();
  if (id != null) { if (additive && S.selIds.has(id)) S.selIds.delete(id); else S.selIds.add(id); }
  S.selV = -1;
}
export function removeObj(id: number) {
  const o = byId(id); if (!o) return;
  if (o.type === "ring") S.objects.forEach((x) => {
    if (x.type === "link") { if (x.from === id) x.from = [o.x, o.y]; if (x.to === id) x.to = [o.x, o.y]; }
    if (x.type === "label" && x.anchor === id) { x.x = o.x + x.dx; x.y = o.y + x.dy; x.anchor = null; }
  });
  setObjects(S.objects.filter((x) => x.id !== id));
  S.selIds.delete(id);
  if (S.draftArea === id) S.draftArea = null;
}
export function translate(o: Obj, dx: number, dy: number) {
  const mv = (p: Pt): Pt => [p[0] + dx, p[1] + dy];
  if (o.type === "ring" || o.type === "spot" || o.type === "lens") { o.x += dx; o.y += dy; }
  else if (o.type === "dist") { o.a = mv(o.a); o.b = mv(o.b); }
  else if (o.type === "angle") { o.a = mv(o.a); o.v = mv(o.v); o.b = mv(o.b); }
  else if (o.type === "grid") { /* sahaya bağlı, taşınmaz */ }
  else if (o.type === "area" || o.type === "pen") o.pts = o.pts.map(mv);
  else if (o.type === "arrow") { o.a = mv(o.a); o.b = mv(o.b); o.c = mv(o.c); }
  else if (o.type === "link") { if (typeof o.from !== "number") o.from = mv(o.from); if (typeof o.to !== "number") o.to = mv(o.to); }
  else if (o.type === "label") { if (o.anchor != null && byId(o.anchor)) { o.dx += dx; o.dy += dy; } else { o.x += dx; o.y += dy; } }
  else if (o.type === "text") { o.x += dx; o.y += dy; }
  else if (o.type === "shape") { o.p1 = mv(o.p1); o.p2 = mv(o.p2); }
}
export function translateSelection(dx: number, dy: number) {
  selected().forEach((o) => {
    if (o.type === "label" && o.anchor != null && S.selIds.has(o.anchor)) return; // halkasıyla zaten gidiyor
    translate(o, dx, dy);
  });
}
export function duplicate() {
  const list = selected(); if (!list.length) return; snap();
  const d = 20 * U(), map = new Map<number, number>(), newIds: number[] = [];
  list.forEach((o) => { const c = clone(o); c.id = S.seq++; map.set(o.id, c.id); translate(c, d, d); S.objects.push(c); newIds.push(c.id); });
  // kopyalanan halkalara bağlı kopyaları yeni halkalara bağla
  newIds.forEach((id) => {
    const c = byId(id)!;
    if (c.type === "link") { if (map.has(c.from)) c.from = map.get(c.from); if (map.has(c.to)) c.to = map.get(c.to); }
    if (c.type === "label" && map.has(c.anchor)) { c.anchor = map.get(c.anchor); c.dx -= d; c.dy -= d; }
  });
  S.selIds = new Set(newIds); S.selV = -1; renderAll(); toast(newIds.length > 1 ? `${newIds.length} öğe çoğaltıldı` : "Çoğaltıldı");
}
export function moveLayer(dir: "up" | "down") {
  const list = selected(); if (!list.length) return; snap();
  const ids = new Set(list.map((o) => o.id)), ob = S.objects;
  if (dir === "up") { for (let i = ob.length - 2; i >= 0; i--) if (ids.has(ob[i].id) && !ids.has(ob[i + 1].id)) [ob[i], ob[i + 1]] = [ob[i + 1], ob[i]]; }
  else { for (let i = 1; i < ob.length; i++) if (ids.has(ob[i].id) && !ids.has(ob[i - 1].id)) [ob[i], ob[i - 1]] = [ob[i - 1], ob[i]]; }
  renderAll();
}
export function deleteSelection() { const list = selected(); if (!list.length) return; snap(); list.forEach((o) => removeObj(o.id)); renderAll(); }
export function finishArea() {
  if (S.draftArea == null) return; const d = byId(S.draftArea);
  if (d && d.pts.length < 3) { removeObj(d.id); toast("Alan için en az 3 köşe gerekir"); }
  S.draftArea = null; renderAll();
}
