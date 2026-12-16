import { $ } from "./dom";
import { platform } from "../platform";

export const DOCKS = ["dockTop", "dockLeft", "dockRight", "dockBottom"];
const dockPos: Record<string, number> = { dockTop: 0.5, dockLeft: 0.5, dockRight: 0.5, dockBottom: 0.5 };
const clampN = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function setDock(id: string, open: boolean) {
  const d = $(id); d.dataset.open = String(open);
  d.querySelector(".toggle")!.setAttribute("aria-expanded", String(open));
  platform.prefs.set("tac-" + id, open ? "1" : "0");
  placeDock(id);
}
export const toggleDock = (id: string) => setDock(id, $(id).dataset.open !== "true");

function placeDock(id: string) {
  const d = $(id), t = d.querySelector(".toggle") as HTMLElement, f = dockPos[id], M = 6;
  t.style.marginLeft = t.style.marginTop = "0px";
  if (id === "dockTop" || id === "dockBottom") {
    const W = window.innerWidth, dw = d.offsetWidth, tw = t.offsetWidth;
    const cx = clampN(f * W, tw / 2 + M, W - tw / 2 - M);
    const left = clampN(cx - dw / 2, M, Math.max(M, W - dw - M));
    d.style.left = left + "px";
    t.style.marginLeft = clampN(cx - left - tw / 2, 0, Math.max(0, dw - tw)) + "px";
  } else {
    const H = window.innerHeight, dh = d.offsetHeight, th = t.offsetHeight;
    const cy = clampN(f * H, th / 2 + M, H - th / 2 - M);
    const top = clampN(cy - dh / 2, M, Math.max(M, H - dh - M));
    d.style.top = top + "px";
    t.style.marginTop = clampN(cy - top - th / 2, 0, Math.max(0, dh - th)) + "px";
  }
}
export const placeAll = () => DOCKS.forEach(placeDock);

/** Açılır menüler: açma düğmeleri kendi kenarı boyunca sürüklenebilir; konum ekran oranı olarak saklanır. */
export function initDocks() {
  DOCKS.forEach((id) => { const v = parseFloat(platform.prefs.get("tac-pos-" + id) || ""); if (v >= 0 && v <= 1) dockPos[id] = v; });
  document.querySelectorAll<HTMLElement>(".dock .toggle").forEach((b) => {
    const id = b.dataset.dock!; let st: { x: number; y: number; moved: boolean } | null = null;
    b.addEventListener("pointerdown", (e) => { if (e.button !== 0) return; st = { x: e.clientX, y: e.clientY, moved: false }; b.setPointerCapture(e.pointerId); });
    b.addEventListener("pointermove", (e) => {
      if (!st) return;
      if (!st.moved && Math.hypot(e.clientX - st.x, e.clientY - st.y) < 5) return;
      st.moved = true; b.classList.add("dragging");
      dockPos[id] = (id === "dockTop" || id === "dockBottom") ? e.clientX / window.innerWidth : e.clientY / window.innerHeight;
      placeDock(id);
    });
    const end = () => {
      if (!st) return;
      if (st.moved) { b.dataset.justDragged = "1"; platform.prefs.set("tac-pos-" + id, String(dockPos[id])); }
      b.classList.remove("dragging"); st = null;
    };
    b.addEventListener("pointerup", end); b.addEventListener("pointercancel", end);
    b.addEventListener("click", () => { if (b.dataset.justDragged) { delete b.dataset.justDragged; return; } toggleDock(id); });
  });
  DOCKS.forEach((id) => setDock(id, platform.prefs.get("tac-" + id) === "1"));
  window.addEventListener("resize", placeAll);
}
