// Zaman çizelgesindeki olay satırları: her kategori bir satır; olaylar sürüklenir, kenarlardan boyutlandırılır, tıklayınca o ana gidilir.
import { S } from "../core/state";
import { FPS } from "../core/constants";
import { $ } from "../ui/dom";
import { fmtT, seekTo, video } from "../video/element";
import { stopEngine } from "../video/engine";
import { exitStop } from "../video/stops";
import { renderAll } from "../render/overlay";
import { updateTimeline } from "../video/timeline";
import { C, deleteEvent, emitCode, onCodeChange } from "./store";
import { matches, type CodeEvent } from "./model";

const MIN = 0.2, snapT = (t: number) => Math.round(t * FPS) / FPS;
let dragging = false, pending = false;

export async function goTo(t: number) {
  stopEngine(); exitStop(); await seekTo(t); renderAll(); updateTimeline();
}

function bar(ev: CodeEvent, color: string, d: number, lane: HTMLElement): HTMLElement {
  const b = document.createElement("button"); b.type = "button"; b.className = "ev-bar" + (C.sel === ev.id ? " on" : "") + (ev.open ? " open" : "");
  b.dataset.id = String(ev.id); b.style.setProperty("--c", color);
  const pos = () => { b.style.left = (d ? (ev.t0 / d) * 100 : 0) + "%"; b.style.width = Math.max(0.25, d ? ((ev.t1 - ev.t0) / d) * 100 : 1) + "%"; };
  pos();
  b.title = `${fmtT(ev.t0)} – ${fmtT(ev.t1)}${ev.open ? " (açık: aynı düğmeye tekrar bas)" : ""}${ev.tags.length ? " · " + ev.tags.join(", ") : ""}`;
  b.setAttribute("aria-label", b.title);
  for (const side of ["l", "r"]) { const h = document.createElement("i"); h.className = "h " + side; b.append(h); }
  b.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !d) return; e.preventDefault();
    const mode = (e.target as HTMLElement).classList.contains("l") ? "l" : (e.target as HTMLElement).classList.contains("r") ? "r" : "move";
    const rect = lane.getBoundingClientRect(), x0 = e.clientX, a0 = ev.t0, b0 = ev.t1; let moved = false;
    dragging = true; b.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      if (!moved && Math.abs(m.clientX - x0) < 3) return; moved = true;
      const dt = ((m.clientX - x0) / rect.width) * d;
      if (mode === "l") ev.t0 = snapT(Math.max(0, Math.min(b0 - MIN, a0 + dt)));
      else if (mode === "r") { ev.t1 = snapT(Math.min(d, Math.max(a0 + MIN, b0 + dt))); if (ev.open) ev.open = false; }
      else { const len = b0 - a0, s = snapT(Math.max(0, Math.min(d - len, a0 + dt))); ev.t0 = s; ev.t1 = s + len; ev.t = Math.min(ev.t1, Math.max(ev.t0, ev.t + (s - a0))); }
      pos();
    };
    const up = () => {
      b.removeEventListener("pointermove", move); b.removeEventListener("pointerup", up); b.removeEventListener("pointercancel", up);
      dragging = false; C.sel = ev.id;
      if (moved) emitCode(); else { emitCode(false); void goTo(ev.t0); }
    };
    b.addEventListener("pointermove", move); b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up);
  });
  b.addEventListener("keydown", (e) => { if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); deleteEvent(ev.id); } else if (e.key === "Enter") void goTo(ev.t0); });
  return b;
}

export function buildEventRows() {
  pending = false; if (dragging) return;
  const host = $("tlEvRows"); host.textContent = "";
  const d = S.videoMode ? video.duration || 0 : 0;
  const frag = document.createDocumentFragment();
  const showAll = S.mode === "code" || S.mode === "stats";
  let any = false;
  for (const b of C.st.buttons) {
    const evs = C.st.events.filter((e) => e.cat === b.id);
    if (!showAll && !evs.length) continue;
    any = true;
    const row = document.createElement("div"); row.className = "tl-row ev-row"; row.dataset.cat = b.id;
    const lbl = document.createElement("div"); lbl.className = "tl-lbl"; lbl.title = `${b.name}${b.key ? " · kısayol " + b.key.toUpperCase() : ""}`;
    const dot = document.createElement("i"); dot.className = "dot"; dot.style.background = b.color;
    const nm = document.createElement("span"); nm.textContent = b.name; const n = document.createElement("em"); n.className = "cnt"; n.textContent = evs.length ? String(evs.length) : "";
    lbl.append(dot, nm, n);
    const lane = document.createElement("div"); lane.className = "tl-lane ph";
    for (const ev of evs) { if (!matches(ev, C.filter)) continue; lane.append(bar(ev, b.color, d, lane)); }
    row.append(lbl, lane); frag.append(row);
  }
  if (!any) { const e = document.createElement("div"); e.className = "tl-empty"; e.textContent = S.videoMode ? "Henüz olay yok. Kodla sekmesinde bir kod düğmesine bas." : "Olay kodlamak için video yükle."; frag.append(e); }
  host.append(frag);
}
export const scheduleEventRows = () => { if (pending) return; pending = true; requestAnimationFrame(() => { if (pending) buildEventRows(); }); };

export function initEventRows() {
  // olay eklendiğinde satır aynı karede (eşzamanlı) güncellenir: tuş → görünür gecikmesi tek kare bile değildir
  onCodeChange(buildEventRows);
  buildEventRows();
}
