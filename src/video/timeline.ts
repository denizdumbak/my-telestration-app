// Çok satırlı, yakınlaştırılabilir zaman çizelgesi + oynatma kontrolleri.
// Satırlar: cetvel, video (durak işaretleri), çizimler (her çizimin görünme aralığı bir çubuk), olay kodları (şimdilik boş).
// Tek oynatma kafası konumu CSS değişkeniyle (--ph) verilir; her karede yalnızca bu değişken güncellenir.
import { S } from "../core/state";
import { FPS, TOL } from "../core/constants";
import { select } from "../core/model";
import { objInterval, rulerStep, sliderFromZoom, zoomFromSlider } from "../core/intervals";
import { onSceneChange } from "../core/hooks";
import { render, renderAll } from "../render/overlay";
import { describe } from "../ui/panel";
import { setTool } from "../tools/toolbar";
import { col } from "../core/color";
import { $ } from "../ui/dom";
import { fmtT, video } from "./element";
import { startEngine, stopEngine } from "./engine";
import { addStop, enterStop, exitStop, stepFrame } from "./stops";
import { exportVideo, cancelExport } from "./export-webcodecs";
import type { Obj, Stop } from "../core/types";
export { objInterval };

const ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z" fill="currentColor" stroke="none"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" stroke="none"/></svg>';
const MAX_ZOOM = 60, MAX_ROWS = 300;

let zoom = 1, laneW = 700, lastDur = -1, rowsPending = false;
const cache = { time: "", frame: "", ph: "", playing: null as boolean | null };

const lblW = () => ($("tlRuler").previousElementSibling as HTMLElement).offsetWidth;

/** Kaydırma alanının genişliğine ve yakınlaştırmaya göre şerit genişliğini ve cetveli yeniden kurar. */
export function renderTimelineLayout() {
  const sc = $("tlScroll"); if (!sc.clientWidth) return;
  laneW = Math.max(240, (sc.clientWidth - lblW()) * zoom);
  $("tlInner").style.setProperty("--lane-w", laneW + "px");
  buildRuler();
}
function buildRuler() {
  const r = $("tlRuler"); r.textContent = ""; const d = video.duration || 0; if (!S.videoMode || !d) return;
  const step = rulerStep(d, laneW);
  const frag = document.createDocumentFragment();
  for (let t = 0; t <= d + 1e-6; t += step) {
    const m = Math.floor(t / 60), s = t - m * 60, lab = step < 1 ? `${m}:${s.toFixed(1).padStart(4, "0")}` : `${m}:${String(Math.round(s)).padStart(2, "0")}`;
    const k = document.createElement("div"); k.className = "tick major"; k.style.left = (t / d) * 100 + "%"; k.innerHTML = `<span>${lab}</span>`; frag.append(k);
    for (let i = 1; i < 5; i++) { const tt = t + (step * i) / 5; if (tt > d) break; const mn = document.createElement("div"); mn.className = "tick"; mn.style.left = (tt / d) * 100 + "%"; frag.append(mn); }
  }
  r.append(frag);
}
export function resetTimelineZoom() { setZoom(1); }
function setZoom(z: number, anchorX?: number) {
  const sc = $("tlScroll"), old = laneW, nz = Math.max(1, Math.min(MAX_ZOOM, z));
  const rect = sc.getBoundingClientRect(), lw = lblW();
  const ax = anchorX != null ? anchorX - rect.left - lw : (sc.clientWidth - lw) / 2;
  const frac = old ? (sc.scrollLeft + ax) / old : 0;
  zoom = nz; renderTimelineLayout();
  sc.scrollLeft = zoom === 1 ? 0 : Math.max(0, frac * laneW - ax);
  ($("tlZoom") as HTMLInputElement).value = String(sliderFromZoom(zoom, MAX_ZOOM));
}

// ---------- satırlar ----------
function sceneRows(d: number) {
  const rows: { o: Obj; stop: Stop | null; iv: [number, number] }[] = [];
  if (S.videoMode) {
    [...S.stops].sort((a, b) => a.t - b.t).forEach((s) => { const list = s === S.activeStop ? S.objects : s.objects; [...list].reverse().forEach((o) => rows.push({ o, stop: s, iv: objInterval(o, s, d) })); });
  } else [...S.objects].reverse().forEach((o) => rows.push({ o, stop: null, iv: [0, 1] }));
  return rows;
}
function buildMarkers() {
  const d = video.duration || 0, box = $("vMarkers"); box.textContent = "";
  S.stops.forEach((s) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "mk" + (s === S.activeStop ? " on" : "");
    b.style.left = (d ? (s.t / d) * 100 : 0) + "%";
    b.title = `Durak ${fmtT(s.t)} · ${s.hold} sn · ${s.objects.length} çizim`; b.setAttribute("aria-label", b.title);
    b.addEventListener("pointerdown", (e) => e.stopPropagation());
    b.addEventListener("click", (e) => { e.stopPropagation(); enterStop(s); });
    box.append(b);
  });
}
function buildRows() {
  rowsPending = false;
  const host = $("tlRows"); host.textContent = "";
  const d = S.videoMode ? video.duration || 0 : 1, rows = sceneRows(d);
  if (!rows.length) { const e = document.createElement("div"); e.className = "tl-empty"; e.textContent = S.videoMode ? "Henüz çizim yok. Bir karede durup çizmeye başla, o kare durak olur." : "Henüz çizim yok."; host.append(e); return; }
  const frag = document.createDocumentFragment();
  rows.slice(0, MAX_ROWS).forEach(({ o, stop, iv }) => {
    const on = S.selIds.has(o.id) && (!stop || stop === S.activeStop);
    const row = document.createElement("div"); row.className = "tl-row" + (on ? " on" : "");
    const lbl = document.createElement("div"); lbl.className = "tl-lbl"; lbl.title = stop ? `${describe(o)} · durak ${fmtT(stop.t)}` : describe(o);
    const dot = document.createElement("i"); dot.className = "dot"; dot.style.background = col(o.color || "#fff");
    const nm = document.createElement("span"); nm.textContent = describe(o); lbl.append(dot, nm);
    const lane = document.createElement("div"); lane.className = "tl-lane ph";
    const bar = document.createElement("button"); bar.type = "button"; bar.className = "tl-bar" + (stop ? "" : " static") + (on ? " on" : "");
    const a = d ? Math.max(0, Math.min(1, iv[0] / d)) : 0, b = d ? Math.max(a, Math.min(1, iv[1] / d)) : 1;
    bar.style.left = a * 100 + "%"; bar.style.width = Math.max(0.3, (b - a) * 100) + "%";
    bar.title = stop ? `${describe(o)}: ${fmtT(iv[0])} – ${fmtT(iv[1])} (durak süresince görünür)` : `${describe(o)}: görüntü boyunca görünür`;
    bar.setAttribute("aria-label", bar.title);
    const pick = () => { if (stop && stop !== S.activeStop) enterStop(stop); if (S.tool !== "select") setTool("select"); select(o.id, false); renderAll(); };
    bar.addEventListener("click", pick); lbl.addEventListener("click", pick);
    lane.append(bar); row.append(lbl, lane); frag.append(row);
  });
  host.append(frag);
  if (rows.length > MAX_ROWS) { const e = document.createElement("div"); e.className = "tl-empty"; e.textContent = `… ve ${rows.length - MAX_ROWS} çizim daha (Katmanlar sekmesinde)`; host.append(e); }
}
const scheduleRows = () => { if (rowsPending) return; rowsPending = true; requestAnimationFrame(() => { if (rowsPending) buildRows(); }); };

const VIDEO_CTRL = ["vPrev", "vPlay", "vNext", "vAddStop", "vExport", "vLoop"];
function syncVideoState() {
  const on = S.videoMode;
  VIDEO_CTRL.forEach((id) => { ($(id) as HTMLButtonElement).disabled = !on; });
  document.querySelectorAll<HTMLButtonElement>("#vSpeed button").forEach((b) => { b.disabled = !on; });
  ($("tlVideoLbl").querySelector("span") as HTMLElement).textContent = on ? (S.videoName || "Video") : "Video";
  $("tlVideoLbl").title = on ? S.videoName : "Görüntü modu: video yükleyince zaman çizelgesi etkinleşir";
}

export function updateTimeline(light?: boolean) {
  const d = S.videoMode ? video.duration || 0 : 0;
  if (!light) {
    syncVideoState(); buildMarkers(); buildRows();
    $("vStopCount").textContent = S.stops.length ? `${S.stops.length} durak` : "";
    if (d !== lastDur) { lastDur = d; renderTimelineLayout(); }
  }
  if (!S.videoMode) {
    if (cache.time !== "-") { cache.time = "-"; $("vTime").textContent = "00:00.0 / 00:00.0"; $("vFrame").textContent = ""; cache.frame = ""; $("tlInner").style.setProperty("--ph", "0%"); cache.ph = "0%"; }
    return;
  }
  const t = S.engine && S.engine.frozen ? S.engine.frozen.stop.t : S.activeStop ? S.activeStop.t : video.currentTime;
  const time = `${fmtT(t)} / ${fmtT(d)}`;
  if (time !== cache.time) { cache.time = time; $("vTime").textContent = time; }
  const fr = "#" + Math.round(t * FPS);
  if (fr !== cache.frame) { cache.frame = fr; $("vFrame").textContent = fr; }
  const pc = d ? (t / d) * 100 : 0, ph = pc.toFixed(3) + "%";
  if (ph !== cache.ph) {
    cache.ph = ph; $("tlInner").style.setProperty("--ph", ph);
    if (zoom > 1 && S.engine) {      // yakınlaştırılmış çizelgede oynatma kafasını görünür tut
      const sc = $("tlScroll"), x = (pc / 100) * laneW, lw = lblW(), vis = sc.clientWidth - lw;
      if (x < sc.scrollLeft || x > sc.scrollLeft + vis - 30) sc.scrollLeft = Math.max(0, x - 80);
    }
  }
  const playing = !!(S.engine && !S.engine.preview);
  if (playing !== cache.playing) { cache.playing = playing; $("vPlay").innerHTML = playing ? ICON_PAUSE : ICON_PLAY; $("vPlay").setAttribute("aria-label", playing ? "Durdur" : "Önizle"); }
}
/** Yeni video yüklendiğinde / modda çıkıldığında önbelleği sıfırlar. */
export function resetTimelineCache() { cache.time = ""; cache.frame = ""; cache.ph = ""; cache.playing = null; lastDur = -1; }

export function setSpeed(v: number) {
  S.speed = v; if (S.videoMode && !S.engine?.rec) video.playbackRate = v;
  document.querySelectorAll<HTMLElement>("#vSpeed button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.speed! === v)));
}
export function nudgeSpeed(dir: 1 | -1) {
  const all = [...document.querySelectorAll<HTMLElement>("#vSpeed button")].map((b) => +b.dataset.speed!);
  const i = Math.max(0, Math.min(all.length - 1, all.indexOf(S.speed) + dir)); setSpeed(all[i]);
}
export function setLoop(on: boolean) { S.loop = on; $("vLoop").setAttribute("aria-pressed", String(on)); }

export function initTimeline() {
  $("vPlay").innerHTML = ICON_PLAY;
  $("vPlay").addEventListener("click", () => { if (S.engine && !S.engine.preview) stopEngine(); else if (!S.engine) startEngine(); });
  $("vPrev").addEventListener("click", () => void stepFrame(-1));
  $("vNext").addEventListener("click", () => void stepFrame(1));
  $("vAddStop").addEventListener("click", () => addStop());
  $("vExport").addEventListener("click", () => void exportVideo());
  $("recCancel").addEventListener("click", () => { if (!cancelExport()) stopEngine(); });
  document.querySelectorAll<HTMLElement>("#vSpeed button").forEach((b) => b.addEventListener("click", () => setSpeed(+b.dataset.speed!)));
  $("vLoop").addEventListener("click", () => setLoop(!S.loop));

  // cetvel ve video şeridinden sürükleyerek gezinme
  let scrubbing = false, lane: HTMLElement | null = null;
  const tAt = (e: PointerEvent) => { const r = lane!.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (video.duration || 0); };
  [$("vTrack"), $("tlRuler")].forEach((ln) => {
    ln.addEventListener("pointerdown", (e) => { if (!S.videoMode || e.button !== 0) return; stopEngine(); exitStop(); scrubbing = true; lane = ln; ln.setPointerCapture(e.pointerId); video.currentTime = tAt(e); updateTimeline(true); });
    ln.addEventListener("pointermove", (e) => { if (!scrubbing || lane !== ln) return; video.currentTime = tAt(e); updateTimeline(true); });
    const endScrub = () => {
      if (!scrubbing || lane !== ln) return; scrubbing = false;
      const hit = S.stops.find((x) => Math.abs(x.t - video.currentTime) < TOL);
      if (hit) enterStop(hit); else { renderAll(); updateTimeline(); }
    };
    ln.addEventListener("pointerup", endScrub); ln.addEventListener("pointercancel", endScrub);
  });
  video.addEventListener("seeked", () => { if (S.videoMode && !S.engine && !S.activeStop) { render(); updateTimeline(true); } });

  // yakınlaştırma
  const slider = $("tlZoom") as HTMLInputElement;
  slider.addEventListener("input", () => setZoom(zoomFromSlider(+slider.value, MAX_ZOOM)));
  $("tlZoomIn").addEventListener("click", () => setZoom(zoom * 1.5));
  $("tlZoomOut").addEventListener("click", () => setZoom(zoom / 1.5));
  $("tlFit").addEventListener("click", () => setZoom(1));
  $("tlScroll").addEventListener("wheel", (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.25 : 1 / 1.25), e.clientX); } }, { passive: false });
  new ResizeObserver(() => renderTimelineLayout()).observe($("tlScroll"));
  onSceneChange(scheduleRows);
  updateTimeline();
}
