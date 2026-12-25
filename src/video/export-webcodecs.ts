import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import { S } from "../core/state";
import { renderAll } from "../render/overlay";
import { $ } from "../ui/dom";
import { toast } from "../ui/toast";
import { platform } from "../platform";
import { seekTo, video } from "./element";
import { drawPlayFrame, drawStopFrame } from "./engine";
import { exitStop } from "./stops";
import { stopEngine } from "./engine";
import { updateTimeline } from "./timeline";
import { exportVideoRT } from "./export-rt";

// Yüksek kaliteli dışa aktarma: WebCodecs ile kare kare MP4.
// Kaynağın her karesi kendi zaman damgasıyla kodlanır (kasma yok), duraklar kare kare üretilir, ses orijinal dosyadan alınır.
let exportCancelFn: (() => void) | null = null;
export function cancelExport(): boolean { if (exportCancelFn) { exportCancelFn(); return true; } return false; }
/** Başka dışa aktarıcılar (oynatma listesi) iptal düğmesini bağlamak için. */
export function setExportCancel(f: (() => void) | null) { exportCancelFn = f; }

type Sel<M> = { mux: M; cfg: VideoEncoderConfig };
export async function pickVideoCodec(w: number, h: number, bitrate: number): Promise<Sel<"avc" | "vp9"> | null> {
  const avc = ["avc1.640033", "avc1.64002a", "avc1.640028", "avc1.4d002a", "avc1.4d0028", "avc1.42002a", "avc1.42001f"];
  const cands: ["avc" | "vp9", string][] = [...avc.map((c) => ["avc", c] as ["avc", string]), ["vp9", "vp09.00.41.08"], ["vp9", "vp09.00.40.08"]];
  for (const [mux, codec] of cands) {
    const cfg: VideoEncoderConfig = { codec, width: w, height: h, bitrate, bitrateMode: "variable", latencyMode: "quality", ...(mux === "avc" ? { avc: { format: "avc" } } : {}) };
    try { const r = await VideoEncoder.isConfigSupported(cfg); if (r && r.supported) return { mux, cfg: (r.config as VideoEncoderConfig) || cfg }; } catch (_) { /* sıradaki */ }
  }
  return null;
}
export async function pickAudioCodec(ch: number, sr = 48000): Promise<Sel<"aac" | "opus"> & { cfg: AudioEncoderConfig } | null> {
  for (const [mux, codec] of [["aac", "mp4a.40.2"], ["opus", "opus"]] as ["aac" | "opus", string][]) {
    const cfg: AudioEncoderConfig = { codec, sampleRate: sr, numberOfChannels: ch, bitrate: 192000 };
    try { const r = await AudioEncoder.isConfigSupported(cfg); if (r && r.supported) return { mux, cfg } as never; } catch (_) { /* sıradaki */ }
  }
  return null;
}
export async function decodeSourceAudio(): Promise<AudioBuffer | null> {
  if (!S.videoFile) return null;
  try { const ac = new OfflineAudioContext(2, 48000, 48000); return await ac.decodeAudioData(await S.videoFile.arrayBuffer()); }
  catch (_) { return null; }   // ses izi yoksa ya da çözülemiyorsa sessiz çıktı
}
const median = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
export function setRec(title: string, note: string | null, pc: number | null) {
  $("recTitle").textContent = title; if (note != null) $("recNote").textContent = note;
  if (pc != null) { $("recPct").textContent = pc + "%"; $("recBar").style.width = pc + "%"; }
}

export const hasWebCodecs = () => !!((window as unknown as { VideoEncoder?: unknown }).VideoEncoder && (window as unknown as { VideoFrame?: unknown }).VideoFrame && "requestVideoFrameCallback" in HTMLVideoElement.prototype);

export async function exportVideo() {
  if (!S.videoMode || !video.duration) return;
  if (!hasWebCodecs()) { void exportVideoRT(); return; }
  stopEngine(); exitStop();
  const cv = S.cv, ctx = S.ctx, W = cv.width, H = cv.height;
  let cancelled = false; exportCancelFn = () => { cancelled = true; };
  $("recBox").hidden = false; setRec("Video hazırlanıyor", "Kareler tek tek işleniyor. Bu sekmeyi açık tut.", 0);
  try {
    // --- kodlayıcılar ---
    const audioBuf = await decodeSourceAudio();
    const ch = audioBuf ? Math.min(2, audioBuf.numberOfChannels) : 0;
    const asel = ch ? await pickAudioCodec(ch) : null;
    const bitrate = Math.max(8e6, Math.min(40e6, Math.round(W * H * 30 * 0.26)));
    const vsel = await pickVideoCodec(W, H, bitrate);
    if (!vsel) { $("recBox").hidden = true; exportCancelFn = null; toast("Bu tarayıcı MP4 kodlamayı desteklemiyor, hızlı kayıt yöntemi kullanılıyor"); void exportVideoRT(); return; }
    const muxer = new Muxer({
      target: new ArrayBufferTarget(),
      video: { codec: vsel.mux, width: W, height: H },
      audio: asel ? { codec: asel.mux, sampleRate: 48000, numberOfChannels: ch } : undefined,
      fastStart: "in-memory", firstTimestampBehavior: "offset",
    });
    let encErr: Error | null = null;
    const venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { encErr = e; } });
    venc.configure(vsel.cfg);
    let lastKey = -1e9;
    const emit = (tsSec: number, durSec: number) => {
      const vf = new VideoFrame(cv, { timestamp: Math.round(tsSec * 1e6), duration: Math.round(durSec * 1e6) });
      const key = tsSec - lastKey >= 2; if (key) lastKey = tsSec;
      venc.encode(vf, { keyFrame: key }); vf.close();
    };
    const drain = async () => { while (venc.encodeQueueSize > 6 && !encErr) await new Promise((r) => setTimeout(r, 4)); };

    // --- görüntü: videoyu sessiz oynatıp her sunulan kareyi yakala ---
    const list = [...S.stops].sort((a, b) => a.t - b.t);
    const freezes: { at: number; dur: number }[] = [];   // ses için: kaynakta hangi anda, ne kadar donduruldu
    let si = 0, acc = 0, prevMT: number | null = null, frameDur = 1 / 30; const deltas: number[] = [];
    const wasMuted = video.muted; video.muted = true; video.playbackRate = 1;
    await seekTo(0);
    // ilk kare (oynatma başladığında yakalanmayabilir) ve 0. saniyedeki duraklar
    drawPlayFrame(0, "x0"); emit(0, frameDur);
    let lastMT = 0;
    while (si < list.length && list[si].t <= frameDur / 2) {
      const s = list[si++], n = Math.max(1, Math.round(s.hold / frameDur));
      for (let k = 0; k < n; k++) { drawStopFrame(s, k * frameDur); emit(frameDur + acc + k * frameDur, frameDur); if (venc.encodeQueueSize > 6) await drain(); }
      freezes.push({ at: 0, dur: n * frameDur }); acc += n * frameDur;
    }
    await new Promise<void>((resolve) => {
      const finish = () => { video.removeEventListener("ended", finish); resolve(); };
      video.addEventListener("ended", finish);
      const onFrame = async (_now: number, meta: VideoFrameCallbackMetadata) => {
        if (cancelled || encErr) { video.pause(); finish(); return; }
        const mt = meta.mediaTime;
        if (mt <= lastMT + 1e-4) { video.requestVideoFrameCallback(onFrame); return; }   // zaten işlenmiş kare
        if (prevMT != null) {
          const d = mt - prevMT;
          if (d > 0.002 && d < 0.2) { deltas.push(d); if (deltas.length > 30) deltas.shift(); frameDur = median(deltas); }
          // kare kaçtıysa (bilgisayar yetişemiyorsa) oynatmayı yavaşlat: her kare yakalansın
          if (deltas.length >= 5 && d > frameDur * 1.6 && video.playbackRate > 0.25) video.playbackRate = Math.max(0.25, video.playbackRate / 2);
        }
        prevMT = mt;
        const pc = Math.min(90, Math.round((mt / video.duration) * 90)); setRec("Video hazırlanıyor", null, pc);
        if (si < list.length && mt >= list[si].t - frameDur / 2) {
          video.pause();
          const s = list[si++], n = Math.max(1, Math.round(s.hold / frameDur));
          for (let k = 0; k < n && !cancelled; k++) {
            drawStopFrame(s, k * frameDur); emit(mt + acc + k * frameDur, frameDur);
            if (venc.encodeQueueSize > 6) await drain();
          }
          freezes.push({ at: mt, dur: n * frameDur }); acc += n * frameDur;
          if (cancelled) { finish(); return; }
          video.requestVideoFrameCallback(onFrame); video.play().catch(() => finish());
          return;
        }
        video.requestVideoFrameCallback(onFrame);
        drawPlayFrame(mt, "x" + mt.toFixed(4));    // kare kare: her karenin kendi maskesi ve anahtar kare konumu
        emit(mt + acc, frameDur); lastMT = mt;
        if (venc.encodeQueueSize > 6) { video.pause(); await drain(); if (!cancelled) video.play().catch(() => finish()); }
      };
      video.requestVideoFrameCallback(onFrame);
      video.play().catch(() => finish());
    });
    video.muted = wasMuted; video.playbackRate = 1;
    // video sonundaki duraklar (son karenin ötesinde kalanlar)
    while (si < list.length && !cancelled) {
      const s = list[si++], n = Math.max(1, Math.round(s.hold / frameDur)), mt = Math.min(s.t, video.duration);
      for (let k = 0; k < n; k++) { drawStopFrame(s, k * frameDur); emit(mt + acc + k * frameDur, frameDur); if (venc.encodeQueueSize > 6) await drain(); }
      freezes.push({ at: mt, dur: n * frameDur }); acc += n * frameDur;
    }
    if (cancelled) throw new Error("cancel");
    await venc.flush(); venc.close();
    if (encErr) throw encErr;

    // --- ses: orijinal ses + donma anlarında sessizlik ---
    if (asel && audioBuf) {
      setRec("Ses işleniyor", null, 92);
      let aErr: Error | null = null;
      const aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { aErr = e; } });
      aenc.configure(asel.cfg);
      const SR = 48000, total = audioBuf.length, chans = [...Array(ch)].map((_, i) => audioBuf.getChannelData(i));
      let outFrames = 0;
      const push = (srcStart: number, n: number) => {   // srcStart < 0 → sessizlik
        for (let off = 0; off < n; off += 4800) {
          const m = Math.min(4800, n - off), data = new Float32Array(m * ch);
          if (srcStart >= 0) for (let c = 0; c < ch; c++) { const a = srcStart + off, seg = chans[c].subarray(Math.min(a, total), Math.min(a + m, total)); data.set(seg, c * m); }
          const ad = new AudioData({ format: "f32-planar", sampleRate: SR, numberOfFrames: m, numberOfChannels: ch, timestamp: Math.round((outFrames * 1e6) / SR), data });
          aenc.encode(ad); ad.close(); outFrames += m;
        }
      };
      let cur = 0;
      for (const f of freezes) {
        const at = Math.round(f.at * SR); if (at > cur) { push(cur, at - cur); cur = at; }
        push(-1, Math.round(f.dur * SR));
      }
      if (total > cur) push(cur, total - cur);
      await aenc.flush(); aenc.close();
      if (aErr) throw aErr;
    }
    setRec("Dosya yazılıyor", null, 98);
    muxer.finalize();
    const blob = new Blob([muxer.target.buffer], { type: "video/mp4" });
    $("recBox").hidden = true; exportCancelFn = null;
    renderAll(); updateTimeline();
    if (vsel.mux !== "avc") toast("Bu tarayıcı H.264 desteklemediği için VP9 MP4 üretildi");
    if (ch && !asel) toast("Ses kodlanamadı, video sessiz kaydedildi");
    const base = (S.videoName || "video").replace(/\.[^.]+$/, "");
    await platform.deliverFile(`${base}_analiz.mp4`, blob, null);
  } catch (err) {
    $("recBox").hidden = true; exportCancelFn = null; video.muted = false; video.playbackRate = 1;
    renderAll(); updateTimeline();
    const e = err as Error | undefined;
    toast(e && e.message === "cancel" ? "Dışa aktarma iptal edildi" : "Dışa aktarma başarısız oldu: " + ((e && e.message) || "bilinmeyen hata"));
  }
}
