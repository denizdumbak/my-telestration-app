// Sun modu (Faz 3b): oynatma listesini tam ekran sunar. ←/→ klip değiştirir, Boşluk oynat/durdur, lazer işaretçi / geçici kalem / halka.
// Geçici çizimler yalnızca #pcv üst tuvalinde yaşar: sahneye, projeye, dışa aktarmaya girmez; Esc ile temizlenir.
import { S } from "../core/state";
import { $, el } from "../ui/dom";
import { toast } from "../ui/toast";
import { platform } from "../platform";
import { fitCanvas } from "../core/canvas";
import { renderAll } from "../render/overlay";
import { fmtT, seekTo, video } from "../video/element";
import { releaseStop, startEngine, stopEngine } from "../video/engine";
import { exitStop } from "../video/stops";
import { type Playlist } from "../clips/model";
import { K, curList, onClipsChange } from "../clips/store";
import { stopsIn, rangeIn } from "../clips/model";

type Tool = "laser" | "pen" | "ring";
type Pt = { x: number; y: number };
export const LASER_MS = 2000;
export const P = {
  on: false, list: null as Playlist | null, idx: 0, tool: "laser" as Tool, stripOpen: true, wait: true, auto: false, playing: false, fullscreen: false,
  laser: [] as (Pt & { t: number })[], pen: [] as Pt[][], rings: [] as Pt[], cur: null as Pt[] | null, second: false,
};
let pcv: HTMLCanvasElement, pg: CanvasRenderingContext2D, raf = 0, idleTimer = 0, goSeq = 0;
const now = () => performance.now();

export function syncOverlay() {
  if (!pcv || !S.cv) return;
  if (pcv.width !== S.cv.width || pcv.height !== S.cv.height) { pcv.width = S.cv.width; pcv.height = S.cv.height; }
  pcv.style.width = S.cv.style.width; pcv.style.height = S.cv.style.height; drawTmp();
}
const toPt = (e: PointerEvent): Pt => { const r = pcv.getBoundingClientRect(); return { x: ((e.clientX - r.left) * pcv.width) / r.width, y: ((e.clientY - r.top) * pcv.height) / r.height }; };
const U = () => pcv.width / 1280;

// ---------- geçici çizimler ----------
function drawTmp() {
  if (!pg) return;
  pg.clearRect(0, 0, pcv.width, pcv.height);
  const u = U(); pg.lineCap = "round"; pg.lineJoin = "round";
  for (const r of P.rings) {
    pg.beginPath(); pg.ellipse(r.x, r.y, 44 * u, 26 * u, 0, 0, Math.PI * 2);
    pg.fillStyle = "rgba(255,212,0,.22)"; pg.fill(); pg.lineWidth = 5 * u; pg.strokeStyle = "#ffd400"; pg.stroke();
  }
  const strokes = P.cur ? [...P.pen, P.cur] : P.pen;
  pg.strokeStyle = "#ffd400"; pg.lineWidth = 5 * u;
  for (const s of strokes) { if (s.length < 1) continue; pg.beginPath(); pg.moveTo(s[0].x, s[0].y); for (let i = 1; i < s.length; i++) pg.lineTo(s[i].x, s[i].y); if (s.length === 1) pg.lineTo(s[0].x + 0.1, s[0].y); pg.stroke(); }
  // lazer izi: 2 sn'de sönen çizgi, ucunda parlak nokta
  const t = now(); P.laser = P.laser.filter((p) => t - p.t < LASER_MS);
  for (let i = 1; i < P.laser.length; i++) {
    const a = P.laser[i - 1], b = P.laser[i], age = (t - b.t) / LASER_MS, al = Math.max(0, 1 - age);
    pg.strokeStyle = `rgba(255,40,40,${(al * 0.9).toFixed(3)})`; pg.lineWidth = (4 + 6 * al) * u; pg.beginPath(); pg.moveTo(a.x, a.y); pg.lineTo(b.x, b.y); pg.stroke();
  }
  const head = P.laser[P.laser.length - 1];
  if (head && t - head.t < LASER_MS) {
    const al = 1 - (t - head.t) / LASER_MS; pg.beginPath(); pg.arc(head.x, head.y, 9 * u, 0, Math.PI * 2);
    pg.fillStyle = `rgba(255,70,70,${(0.4 + 0.6 * al).toFixed(3)})`; pg.shadowColor = "#ff2a2a"; pg.shadowBlur = 18 * u; pg.fill(); pg.shadowBlur = 0;
  }
}
function loop() { raf = 0; drawTmp(); if (P.laser.length || P.cur) raf = requestAnimationFrame(loop); }
const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
export function clearTmp() { P.laser = []; P.pen = []; P.rings = []; P.cur = null; drawTmp(); }
/** Test ve tanılama: ekrandaki geçici öğelerin sayısı. */
export const tmpCount = () => P.laser.length + P.pen.length + P.rings.length + (P.cur ? 1 : 0);

function initPointer() {
  pcv.addEventListener("pointermove", (e) => {
    if (!P.on) return; const p = toPt(e);
    if (P.tool === "laser") { P.laser.push({ ...p, t: now() }); if (P.laser.length > 400) P.laser.shift(); kick(); }
    else if (P.tool === "pen" && P.cur) { P.cur.push(p); kick(); }
  });
  pcv.addEventListener("pointerdown", (e) => {
    if (!P.on || e.button !== 0) return; const p = toPt(e);
    if (P.tool === "pen") { P.cur = [p]; pcv.setPointerCapture(e.pointerId); kick(); }
    else if (P.tool === "ring") { P.rings.push(p); drawTmp(); }
    else if (P.tool === "laser") { P.laser.push({ ...p, t: now() }); kick(); }
  });
  const up = () => { if (P.cur) { P.pen.push(P.cur); P.cur = null; drawTmp(); } };
  pcv.addEventListener("pointerup", up); pcv.addEventListener("pointercancel", up);
  window.addEventListener("pointermove", () => { if (!P.on) return; document.body.classList.remove("pres-idle"); clearTimeout(idleTimer); idleTimer = window.setTimeout(() => { if (P.on) document.body.classList.add("pres-idle"); }, 3000); });
}

// ---------- klip gezinme ve oynatma ----------
const clip = () => P.list?.clips[P.idx] || null;
export async function goClip(i: number, play = false) {
  const pl = P.list; if (!pl || !pl.clips.length) return;
  if (i < 0 || i >= pl.clips.length) { toast(i < 0 ? "İlk klip" : "Son klip"); return; }
  const my = ++goSeq; stopEngine(); exitStop(); P.playing = false;
  P.idx = i; clearTmpLaser(); refresh();
  await seekTo(pl.clips[i].t0); if (my !== goSeq) return;
  renderAll(); refresh();
  if (play) playClip();
}
const clearTmpLaser = () => { P.laser = []; drawTmp(); };
export function playClip() {
  const c = clip(); if (!c) return;
  if (video.currentTime >= c.t1 - 0.05 || video.currentTime < c.t0 - 0.05) {
    const my = ++goSeq; void seekTo(c.t0).then(() => { if (my === goSeq) playClip(); }); return;
  }
  P.playing = true; refresh();
  startEngine({ clip: { t0: c.t0, t1: c.t1, waitStops: P.wait, onEnd: () => {
    P.playing = false; refresh();
    if (P.auto && P.list && P.idx + 1 < P.list.clips.length) void goClip(P.idx + 1, true);
  } } });
}
export function toggle() {
  if (!P.list?.clips.length) return;
  if (S.engine) { if (S.engine.frozen) { releaseStop(); return; } stopEngine(); P.playing = false; refresh(); return; }
  playClip();
}
export const next = () => goClip(P.idx + 1, P.playing || !!S.engine);
export const prev = () => goClip(P.idx - 1, P.playing || !!S.engine);

// ---------- arayüz ----------
function refresh() {
  if (!P.on) return;
  const c = clip(), pl = P.list, n = pl?.clips.length || 0;
  $("presEmpty").hidden = n > 0;
  $("presHud").hidden = !c;
  if (c) {
    $("presName").textContent = c.name; $("presNote").textContent = c.note; $("presNote").hidden = !c.note;
    $("presPos").textContent = `${P.idx + 1} / ${n}`;
    const st = S.engine?.frozen ? "durak: Boşluk ile devam" : P.playing ? "oynuyor" : "durdu";
    $("presState").textContent = st;
  }
  document.querySelectorAll<HTMLElement>("#presTools button[data-ptool]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.ptool === P.tool)));
  $("presStrip").hidden = !P.stripOpen || n === 0; $("presListBtn").setAttribute("aria-pressed", String(P.stripOpen));
  const ol = $("presList");
  if (ol.dataset.n !== String(n) || ol.dataset.id !== String(pl?.id) || ol.dataset.v !== listSig()) {
    ol.textContent = ""; ol.dataset.n = String(n); ol.dataset.id = String(pl?.id); ol.dataset.v = listSig();
    pl?.clips.forEach((cl, i) => {
      const li = el("li", { "data-i": i, tabindex: "0" }, [el("b", { text: String(i + 1) }), el("span", { text: cl.name }), el("em", { text: fmtT(cl.t1 - cl.t0).replace(/^00:/, "") })]);
      li.addEventListener("click", () => void goClip(i, false));
      li.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.stopPropagation(); void goClip(i, false); } });
      ol.append(li);
    });
  }
  ol.querySelectorAll("li").forEach((li, i) => li.classList.toggle("on", i === P.idx));
}
const listSig = () => (P.list ? P.list.clips.map((c) => c.id + c.name + c.t0 + c.t1).join("|") : "");
let barRaf = 0, lastPct = -1;
function barLoop() {
  barRaf = 0; if (!P.on) return;
  const c = clip();
  if (c) { const pc = Math.max(0, Math.min(100, ((video.currentTime - c.t0) / Math.max(0.1, c.t1 - c.t0)) * 100)); const r = Math.round(pc * 5) / 5; if (r !== lastPct) { lastPct = r; $("presBar").style.width = r + "%"; } }
  if (S.engine?.frozen && $("presState").textContent === "oynuyor") refresh();
  barRaf = requestAnimationFrame(barLoop);
}

export async function setFullscreen(on: boolean) {
  try {
    if (on) { const r = await platform.present?.enter(); P.second = !!r?.second; P.fullscreen = true; }
    else { await platform.present?.exit(); P.fullscreen = false; P.second = false; }
  } catch (_) { P.fullscreen = false; }
  requestAnimationFrame(() => { fitCanvas(); renderAll(); syncOverlay(); });
}

export function enterPresent() {
  if (P.on) return; P.on = true; P.list = curList() || null; P.idx = 0;
  stopEngine(); exitStop();
  $("pres").hidden = false; pcv.hidden = false; document.body.classList.add("presenting");
  requestAnimationFrame(() => { fitCanvas(); renderAll(); syncOverlay(); });
  void setFullscreen(true);
  if (!barRaf) barRaf = requestAnimationFrame(barLoop);
  if (P.list?.clips.length && S.videoMode) void goClip(0, false); else refresh();
  document.body.classList.remove("pres-idle");
}
export function exitPresent() {
  if (!P.on) return; P.on = false; goSeq++; stopEngine(); P.playing = false; clearTmp();
  $("pres").hidden = true; pcv.hidden = true; document.body.classList.remove("presenting", "pres-idle");
  void setFullscreen(false); renderAll();
}
export function setTool(t: Tool) { P.tool = t; refresh(); }

/** Sun modunda klavye. İşlendiyse true. */
export function handlePresentKey(e: KeyboardEvent): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  const k = e.key.toLowerCase();
  if (e.key === "ArrowRight") { e.preventDefault(); void next(); return true; }
  if (e.key === "ArrowLeft") { e.preventDefault(); void prev(); return true; }
  if (e.key === " ") { e.preventDefault(); toggle(); return true; }
  if (e.key === "Escape") { e.preventDefault(); clearTmp(); return true; }
  if (k === "1" || k === "l") { setTool("laser"); return true; }
  if (k === "2" || k === "p") { setTool("pen"); return true; }
  if (k === "3" || k === "h") { setTool("ring"); return true; }
  if (k === "s") { P.stripOpen = !P.stripOpen; refresh(); return true; }
  if (k === "f") { void setFullscreen(!P.fullscreen); return true; }
  if (k === "x") { document.querySelector<HTMLElement>(".modes [data-mode=draw]")!.click(); return true; }
  return false;
}

export function initPresent() {
  pcv = $("pcv") as HTMLCanvasElement; pg = pcv.getContext("2d")!; pcv.hidden = true;
  initPointer();
  document.querySelectorAll<HTMLElement>("#presTools button[data-ptool]").forEach((b) => b.addEventListener("click", () => setTool(b.dataset.ptool as Tool)));
  $("presClear").addEventListener("click", clearTmp);
  $("presListBtn").addEventListener("click", () => { P.stripOpen = !P.stripOpen; refresh(); });
  $("presFs").addEventListener("click", () => void setFullscreen(!P.fullscreen));
  $("presExit").addEventListener("click", () => document.querySelector<HTMLElement>(".modes [data-mode=draw]")!.click());
  $("presEmptyBack").addEventListener("click", () => document.querySelector<HTMLElement>(".modes [data-mode=draw]")!.click());
  // onay kutusu odakta kalırsa Boşluk/ok tuşları sunumu değil kutuyu yönetirdi: değişince odak bırakılır
  $("presWait").addEventListener("change", (e) => { const i = e.target as HTMLInputElement; P.wait = i.checked; i.blur(); });
  $("presAuto").addEventListener("change", (e) => { const i = e.target as HTMLInputElement; P.auto = i.checked; i.blur(); });
  $("presPrev").addEventListener("click", () => void prev()); $("presNext").addEventListener("click", () => void next()); $("presPlay").addEventListener("click", toggle);
  document.addEventListener("fullscreenchange", () => { if (P.on) { P.fullscreen = !!document.fullscreenElement; requestAnimationFrame(() => { fitCanvas(); renderAll(); syncOverlay(); }); } });
  onClipsChange(() => { if (P.on) { P.list = K.st.lists.find((l) => l.id === P.list?.id) || curList() || null; refresh(); } });
  void stopsIn; void rangeIn;
}
