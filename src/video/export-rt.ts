import { S } from "../core/state";
import { FPS } from "../core/constants";
import { $ } from "../ui/dom";
import { toast } from "../ui/toast";
import { platform } from "../platform";
import { audioDest, ensureAudio, seekTo, video } from "./element";
import { startEngine, stopEngine } from "./engine";
import { exitStop } from "./stops";

function pickMime() {
  // yalnızca H.264 MP4 (Instagram/WhatsApp uyumlu); yoksa WebM
  const c = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4;codecs=avc1,mp4a", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  return c.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
}
// MediaRecorder'ın WebM dosyalarında süre bilgisi eksik kalır; küçük bir kütüphaneyle eklenir (hata olursa dosya olduğu gibi verilir)
async function fixWebmDuration(blob: Blob, ms: number): Promise<Blob> {
  try {
    const mod = await Promise.race([import("fix-webm-duration"), new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 8000))]);
    const fn = (mod as unknown as { default: (b: Blob, d: number, cb: (b: Blob) => void) => void }).default;
    return await new Promise<Blob>((res) => fn(blob, ms, res));
  } catch (_) { return blob; }
}

/** Yedek yöntem: gerçek zamanlı kayıt (WebCodecs olmayan tarayıcılar için). */
export async function exportVideoRT() {
  if (!S.videoMode || !video.duration) return;
  if (!window.MediaRecorder || !S.cv.captureStream) { toast("Bu tarayıcı video kaydını desteklemiyor, Chrome kullan"); return; }
  stopEngine(); exitStop(); ensureAudio();
  await seekTo(0);
  const mime = pickMime(), stream = S.cv.captureStream(FPS);
  if (audioDest) audioDest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
  let rec: MediaRecorder;
  try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 10000000 } : undefined); }
  catch (_) { rec = new MediaRecorder(stream); }
  const chunks: Blob[] = []; let cancelled = false;
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const total = (video.duration || 0) + S.stops.reduce((a, x) => a + x.hold, 0), t0 = performance.now();
  rec.onstop = async () => {
    stream.getVideoTracks().forEach((t) => t.stop());
    $("recBox").hidden = true;
    if (cancelled) { toast("Kayıt iptal edildi"); return; }
    const type = rec.mimeType || mime || "video/webm", ext = type.includes("mp4") ? "mp4" : "webm";
    const base = (S.videoName || "video").replace(/\.[^.]+$/, "");
    let blob = new Blob(chunks, { type });
    if (ext === "webm") blob = await fixWebmDuration(blob, performance.now() - t0);
    await platform.deliverFile(`${base}_analiz.${ext}`, blob, null);
  };
  $("recTitle").textContent = "Video kaydediliyor"; $("recNote").textContent = "Kayıt gerçek zamanlı sürer. Bu sekmeyi açık ve önde tut."; $("recPct").textContent = "0%"; $("recBar").style.width = "0%";
  $("recBox").hidden = false;
  rec.start(500);
  startEngine({ rec: {
    onProgress: () => { const pc = Math.min(99, Math.round(((performance.now() - t0) / 1000 / total) * 100)); $("recPct").textContent = pc + "%"; $("recBar").style.width = pc + "%"; },
    finish: () => setTimeout(() => { if (rec.state !== "inactive") rec.stop(); }, 300),
    cancel: () => { cancelled = true; if (rec.state !== "inactive") rec.stop(); },
  } });
}
