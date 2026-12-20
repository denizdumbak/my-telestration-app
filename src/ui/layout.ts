// Pro analiz düzeni: sağ panel sekmeleri, yeniden boyutlandırma, panel gizleme, mod sekmeleri (Kodla / Çiz / Sun) ve odak modu.
// Düzen tercihleri platform adaptörü üzerinden saklanır (platform.prefs).
import { S } from "../core/state";
import { platform } from "../platform";
import { fitCanvas } from "../core/canvas";
import { render } from "../render/overlay";
import { stopEngine } from "../video/engine";
import { $ } from "./dom";
import { placeAll, setDock } from "./docks";
import { renderTimelineLayout, updateTimeline } from "../video/timeline";
import { emitCode } from "../code/store";
import { enterPresent, exitPresent } from "../present/present";
import { refreshClipsPanel } from "../clips/panel";

export interface LayoutPrefs { rightW: number; tlH: number; right: boolean; tl: boolean; toolbar: boolean; tab: string }
export const PREF_LAYOUT = "tac-layout", PREF_FOCUS = "tac-focus";
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const defaults = (): LayoutPrefs => ({
  rightW: Math.round(clamp(window.innerWidth * 0.2, 290, 360)),
  tlH: Math.round(clamp(window.innerHeight * 0.27, 190, 300)),
  right: true, tl: true, toolbar: true, tab: "props",
});
let L: LayoutPrefs = defaults();

function load() {
  try { const raw = platform.prefs.get(PREF_LAYOUT); if (raw) L = { ...defaults(), ...JSON.parse(raw) }; } catch (_) { L = defaults(); }
}
const save = () => platform.prefs.set(PREF_LAYOUT, JSON.stringify(L));
export const getLayout = () => ({ ...L });

/** Pencere ve panel sınırları: orta alan en az 520 px genişlikte, görüntü en az 200 px yükseklikte kalır. */
function limits() {
  const maxRight = Math.max(240, window.innerWidth - 52 - 520), maxTl = Math.max(110, window.innerHeight - 44 - 44 - 6 - 230);
  return { minRight: 240, maxRight: Math.min(560, maxRight), minTl: 110, maxTl: Math.min(460, maxTl) };
}
function apply(refit = true) {
  const lim = limits();
  L.rightW = clamp(L.rightW, lim.minRight, lim.maxRight); L.tlH = clamp(L.tlH, lim.minTl, lim.maxTl);
  const ws = $("workspace"), mid = $("mid");
  ws.style.setProperty("--right-w", L.rightW + "px"); mid.style.setProperty("--tl-h", L.tlH + "px");
  ws.dataset.right = L.right ? "open" : "closed"; mid.dataset.tl = L.tl ? "open" : "closed"; ws.dataset.toolbar = L.toolbar ? "open" : "closed";
  document.querySelectorAll<HTMLElement>("[data-act=togRight]").forEach((b) => b.setAttribute("aria-pressed", String(L.right)));
  document.querySelectorAll<HTMLElement>("[data-act=togTl]").forEach((b) => b.setAttribute("aria-pressed", String(L.tl)));
  if (refit) { requestAnimationFrame(() => { fitCanvas(); render(); renderTimelineLayout(); }); }
}

// ---------- sağ panel sekmeleri ----------
export function showTab(name: string) {
  if (document.body.classList.contains("focus")) { setDock("dockRight", true); return; }
  if (!L.right) { L.right = true; apply(); save(); }
  document.querySelectorAll<HTMLElement>(".tabs [role=tab]").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === name)));
  document.querySelectorAll<HTMLElement>(".tabbody").forEach((p) => { p.hidden = p.dataset.tab !== name; });
  if (L.tab !== name) { L.tab = name; save(); }
  if (name === "clips") refreshClipsPanel();
}
function initTabs() {
  const tabs = [...document.querySelectorAll<HTMLElement>(".tabs [role=tab]")];
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => showTab(t.dataset.tab!));
    t.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return; e.preventDefault();
      const n = tabs[(i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length]; n.focus(); showTab(n.dataset.tab!);
    });
  });
  showTab(L.tab || "props");
}

// ---------- yeniden boyutlandırma ----------
function initSplit(id: string, axis: "x" | "y") {
  const el = $(id); let start = 0, base = 0;
  const set = (v: number) => { if (axis === "x") L.rightW = v; else L.tlH = v; apply(false); renderTimelineLayout(); };
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return; el.setPointerCapture(e.pointerId); el.classList.add("dragging"); document.body.classList.add("resizing");
    start = axis === "x" ? e.clientX : e.clientY; base = axis === "x" ? L.rightW : L.tlH;
  });
  el.addEventListener("pointermove", (e) => {
    if (!el.hasPointerCapture(e.pointerId)) return;
    const d = (axis === "x" ? e.clientX : e.clientY) - start; set(base - d);    // sağ panel ve alt panel: büyütmek için yukarı/sola çek
  });
  const end = (e: PointerEvent) => {
    if (!el.hasPointerCapture(e.pointerId)) return; el.releasePointerCapture(e.pointerId); el.classList.remove("dragging"); document.body.classList.remove("resizing");
    apply(); save();
  };
  el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
  el.addEventListener("dblclick", () => { const d = defaults(); if (axis === "x") L.rightW = d.rightW; else L.tlH = d.tlH; apply(); save(); });
  el.addEventListener("keydown", (e) => {
    const k = e.key, step = e.shiftKey ? 48 : 16; let d = 0;
    if (axis === "x") d = k === "ArrowLeft" ? step : k === "ArrowRight" ? -step : 0; else d = k === "ArrowUp" ? step : k === "ArrowDown" ? -step : 0;
    if (!d) return; e.preventDefault(); set((axis === "x" ? L.rightW : L.tlH) + d); save();
  });
}

// ---------- panel gizleme ----------
export function togglePanel(which: "right" | "tl" | "toolbar") {
  if (document.body.classList.contains("focus")) return false;
  if (which === "right") L.right = !L.right; else if (which === "tl") L.tl = !L.tl; else L.toolbar = !L.toolbar;
  apply(); save(); return true;
}

// ---------- modlar ----------
const MODE_INFO: Record<string, { title: string; text: string; icon: string }> = {
  code: { title: "Kodla", icon: '<path d="M5 4v16M5 5h11l-2 4 2 4H5"/>', text: "Maçı izlerken olay düğmeleriyle (pas, şut, top kaybı…) an kodlayacağın ekran. Olaylar zaman çizelgesindeki olay satırına düşer; sonra klip ve oynatma listesi olur. Faz 3'te gelecek." },
  present: { title: "Sun", icon: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>', text: "Hazırladığın klipleri ve çizimleri tam ekran, oynatma listesi sırasıyla sunacağın ekran. Faz 3'te gelecek." },
};
export type Mode = "code" | "draw" | "montage" | "stats" | "present";
export function setMode(m: Mode) {
  if (S.mode === m) return;
  const was = S.mode;
  if (was === "present") exitPresent();
  stopEngine(); S.mode = m; document.body.dataset.mode = m;
  document.querySelectorAll<HTMLElement>(".modes [role=tab]").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.mode === m)));
  const scr = $("modeScreen"), info = MODE_INFO[m];
  scr.hidden = true;
  void scr; void info;
  if (m === "code" || m === "stats") showTab("code");
  if (m === "montage") showTab("clips");
  emitCode(false);
  if (m === "stats") requestAnimationFrame(() => {
    const d = document.querySelector<HTMLDetailsElement>('.csec[data-sec="matrix"]');
    if (d) { d.open = true; d.scrollIntoView({ block: "nearest" }); }
  });
  if (m === "present") enterPresent();
  else requestAnimationFrame(() => { fitCanvas(); render(); });
}
function initModes() {
  document.querySelectorAll<HTMLElement>(".modes [role=tab]").forEach((t) => t.addEventListener("click", () => setMode(t.dataset.mode as Mode)));
}

// ---------- odak modu ----------
const moveInto = (id: string, parent: HTMLElement, before?: HTMLElement | null) => { const n = $(id); if (before) parent.insertBefore(n, before); else parent.append(n); };
export const isFocus = () => document.body.classList.contains("focus");
export function setFocus(on: boolean, persist = true) {
  if (on === isFocus()) return;
  stopEngine();
  document.body.classList.toggle("focus", on);
  if (on) {
    const rc = $("rightContent");
    ["secTeams", "secGround", "stopBox", "props", "secLayers"].forEach((id) => rc.append($(id)));
    const tl = $("timeline"); tl.append($("transport"), $("tlPanel"));
  } else {
    const pb = $("tab-props"); ["stopBox", "props", "secTeams", "secGround"].forEach((id) => pb.append($(id)));
    $("tab-layers").append($("secLayers"));
    const mid = $("mid"); moveInto("transport", mid, $("splitTl")); moveInto("tlPanel", mid);
  }
  if (persist) platform.prefs.set(PREF_FOCUS, on ? "1" : "0");
  apply(false);
  requestAnimationFrame(() => { fitCanvas(); render(); placeAll(); renderTimelineLayout(); updateTimeline(); });
}
export const toggleFocus = () => setFocus(!isFocus());

export function initLayout() {
  load(); initTabs(); initSplit("splitRight", "x"); initSplit("splitTl", "y"); initModes(); apply(false);
  window.addEventListener("resize", () => { apply(); });
  // dar ekranlarda (telefon) ve kayıtlı tercihe göre odak modu
  const saved = platform.prefs.get(PREF_FOCUS);
  const wantFocus = saved === "1" || (saved == null && (window.innerWidth < 1000 || window.innerHeight < 560));
  if (wantFocus) setFocus(true, false);
  const ro = new ResizeObserver(() => { fitCanvas(); render(); });
  ro.observe($("stage"));
}
