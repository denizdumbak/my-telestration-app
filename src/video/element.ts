import { S } from "../core/state";

/** Kaynak video öğesi (ekranda gösterilmez; kareler tuvale çizilir). */
export const video = document.createElement("video");
video.playsInline = true; video.preload = "auto";

let audioCtx: AudioContext | null = null;
export let audioDest: MediaStreamAudioDestinationNode | null = null;
/** Gerçek zamanlı kayıt yedeği için videonun sesini hem hoparlöre hem kayda yönlendirir. */
export function ensureAudio() {
  if (audioCtx) { if (audioCtx.state === "suspended") void audioCtx.resume(); return; }
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AC();
    const src = audioCtx.createMediaElementSource(video);
    audioDest = audioCtx.createMediaStreamDestination();
    src.connect(audioDest); src.connect(audioCtx.destination);
  } catch (_) { audioCtx = null; audioDest = null; }
}

/** Şu an ekranda gösterilen kaynak zamanı: aktif durağın karesi ya da videonun konumu. */
export const curTime = () => (S.activeStop ? S.activeStop.t : video.currentTime);

export const fmtT = (t: number) => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), sec = t - m * 60; return `${String(m).padStart(2, "0")}:${sec.toFixed(1).padStart(4, "0")}`; };

export function seekTo(t: number): Promise<void> {
  return new Promise((res) => {
    t = Math.max(0, Math.min(video.duration || 0, t));
    if (Math.abs(video.currentTime - t) < 1e-3 && video.readyState >= 2) { res(); return; }
    const done = () => { video.removeEventListener("seeked", done); res(); };
    video.addEventListener("seeked", done); video.currentTime = t;
  });
}
export function captureFrame(): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = S.cv.width; c.height = S.cv.height;
  c.getContext("2d")!.drawImage(video, 0, 0, c.width, c.height); return c;
}
