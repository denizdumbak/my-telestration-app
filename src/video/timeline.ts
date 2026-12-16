import { S } from "../core/state";
import { TOL } from "../core/constants";
import { render } from "../render/overlay";
import { renderAll } from "../render/overlay";
import { $ } from "../ui/dom";
import { fmtT, video } from "./element";
import { startEngine, stopEngine } from "./engine";
import { addStop, enterStop, exitStop, stepFrame } from "./stops";
import { exportVideo, cancelExport } from "./export-webcodecs";

const ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z" fill="currentColor" stroke="none"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" stroke="none"/></svg>';

export function updateTimeline(light?: boolean) {
  if (!S.videoMode) return;
  const d = video.duration || 0;
  const t = S.engine && S.engine.frozen ? S.engine.frozen.stop.t : S.activeStop ? S.activeStop.t : video.currentTime;
  $("vTime").textContent = `${fmtT(t)} / ${fmtT(d)}`;
  const pc = d ? (t / d) * 100 : 0;
  $("vFill").style.width = pc + "%"; $("vHead").style.left = pc + "%";
  const playing = !!(S.engine && !S.engine.preview);
  $("vPlay").innerHTML = playing ? ICON_PAUSE : ICON_PLAY; $("vPlay").setAttribute("aria-label", playing ? "Durdur" : "Önizle");
  if (light) return;
  $("vStopCount").textContent = S.stops.length ? `${S.stops.length} durak` : "";
  const box = $("vMarkers"); box.textContent = "";
  S.stops.forEach((s) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "mk" + (s === S.activeStop ? " on" : "");
    b.style.left = (d ? (s.t / d) * 100 : 0) + "%";
    b.title = `Durak ${fmtT(s.t)} · ${s.hold} sn · ${s.objects.length} çizim`; b.setAttribute("aria-label", b.title);
    b.addEventListener("pointerdown", (e) => e.stopPropagation());
    b.addEventListener("click", (e) => { e.stopPropagation(); enterStop(s); });
    box.append(b);
  });
}

export function initTimeline() {
  $("vPlay").addEventListener("click", () => { if (S.engine && !S.engine.preview) stopEngine(); else if (!S.engine) startEngine(); });
  $("vPrev").addEventListener("click", () => void stepFrame(-1));
  $("vNext").addEventListener("click", () => void stepFrame(1));
  $("vAddStop").addEventListener("click", () => addStop());
  $("vExport").addEventListener("click", () => void exportVideo());
  $("recCancel").addEventListener("click", () => { if (!cancelExport()) stopEngine(); });
  const track = $("vTrack"); let scrubbing = false;
  const tAt = (e: PointerEvent) => { const r = track.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (video.duration || 0); };
  track.addEventListener("pointerdown", (e) => { if (!S.videoMode) return; stopEngine(); exitStop(); scrubbing = true; track.setPointerCapture(e.pointerId); video.currentTime = tAt(e); updateTimeline(true); });
  track.addEventListener("pointermove", (e) => { if (!scrubbing) return; video.currentTime = tAt(e); updateTimeline(true); });
  const endScrub = () => {
    if (!scrubbing) return; scrubbing = false;
    const hit = S.stops.find((x) => Math.abs(x.t - video.currentTime) < TOL);
    if (hit) enterStop(hit); else { renderAll(); updateTimeline(); }
  };
  track.addEventListener("pointerup", endScrub); track.addEventListener("pointercancel", endScrub);
  video.addEventListener("seeked", () => { if (S.videoMode && !S.engine && !S.activeStop) { render(); updateTimeline(true); } });
}
