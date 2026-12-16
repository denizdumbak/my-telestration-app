// Oynatma listesini tek MP4 olarak dışa aktarır (WebCodecs, kare kare). Her klip kaynaktan kendi aralığıyla alınır; aralıktaki
// duraklar donar ve anlatılır, aralık çizimleri oynarken görünür; klipler arasına başlık kartı ve solma geçişi girer.
import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import { S } from "../core/state";
import { renderAll } from "../render/overlay";
import { $ } from "../ui/dom";
import { toast } from "../ui/toast";
import { platform } from "../platform";
import { seekTo, video } from "../video/element";
import { drawPlayFrame, drawStopFrame, stopEngine } from "../video/engine";
import { exitStop } from "../video/stops";
import { updateTimeline } from "../video/timeline";
import { decodeSourceAudio, hasWebCodecs, pickAudioCodec, pickVideoCodec, setExportCancel, setRec } from "../video/export-webcodecs";
import { type Clip, OUT_FPS, type Playlist, framesOf, planPlaylist, stopsIn } from "./model";
import { drawTitleCard } from "./card";
import { K } from "./store";

const FD = 1 / OUT_FPS;
const median = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
/** Klibe giren durakların toplam donma süresi (çıktı karesine yuvarlanmış). */
export const holdOfClip = (c: Clip) => stopsIn(S.stops, c).reduce((n, s) => n + framesOf(s.hold) * FD, 0);
export const planOf = (pl: Playlist) => planPlaylist(pl, holdOfClip);
const copyCanvas = (src: HTMLCanvasElement) => { const c = document.createElement("canvas"); c.width = src.width; c.height = src.height; c.getContext("2d")!.drawImage(src, 0, 0); return c; };
/** Dosya adı: Türkçe harfler ASCII'ye çevrilir (her sistemde ve tarayıcıda sorunsuz indirilsin). */
export const safeName = (s: string) => (s || "liste").replace(/[çÇğĞıİöÖşŞüÜ]/g, (c) => "cCgGiIoOsSuU"["çÇğĞıİöÖşŞüÜ".indexOf(c)]).replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "liste";

export async function exportPlaylist(pl: Playlist): Promise<void> {
  if (!S.videoMode || !video.duration) { toast("Önce videoyu yükle"); return; }
  if (!pl.clips.length) { toast("Listede klip yok"); return; }
  if (!hasWebCodecs()) { toast("Oynatma listesi MP4 çıktısı için WebCodecs destekli bir tarayıcı gerekir (Chrome, Edge ya da masaüstü uygulaması)"); return; }
  stopEngine(); exitStop();
  const cv = S.cv, ctx = S.ctx, W = cv.width, H = cv.height;
  const plan = planOf(pl); const total = plan.total;
  let cancelled = false; setExportCancel(() => { cancelled = true; });
  $("recBox").hidden = false; setRec("Oynatma listesi hazırlanıyor", "Klipler tek tek işleniyor. Bu sekmeyi açık tut.", 0);
  const wasMuted = video.muted;
  try {
    const audioBuf = await decodeSourceAudio();
    const ch = audioBuf ? Math.min(2, audioBuf.numberOfChannels) : 0;
    const asel = ch ? await pickAudioCodec(ch) : null;
    const bitrate = Math.max(8e6, Math.min(40e6, Math.round(W * H * 30 * 0.26)));
    const vsel = await pickVideoCodec(W, H, bitrate);
    if (!vsel) throw new Error("Bu tarayıcı MP4 kodlamayı desteklemiyor");
    const muxer = new Muxer({
      target: new ArrayBufferTarget(), video: { codec: vsel.mux, width: W, height: H },
      audio: asel ? { codec: asel.mux, sampleRate: 48000, numberOfChannels: ch } : undefined, fastStart: "in-memory", firstTimestampBehavior: "offset",
    });
    let encErr: Error | null = null;
    const venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { encErr = e; } });
    venc.configure(vsel.cfg);
    let lastKey = -1e9, forceKey = true;
    const emit = (ts: number, dur: number) => {
      const vf = new VideoFrame(cv, { timestamp: Math.round(ts * 1e6), duration: Math.round(dur * 1e6) });
      const key = forceKey || ts - lastKey >= 2; if (key) lastKey = ts; forceKey = false;
      venc.encode(vf, { keyFrame: key }); vf.close();
    };
    const drain = async () => { while (venc.encodeQueueSize > 6 && !encErr) await new Promise((r) => setTimeout(r, 4)); };
    const progress = (outT: number) => setRec("Oynatma listesi hazırlanıyor", null, Math.min(90, Math.round((outT / Math.max(total, 0.1)) * 90)));
    // ses işlemleri: kaynaktan aralık ya da sessizlik, çıktı sırasıyla
    const aops: { src: number; n: number }[] = [];       // src < 0: sessizlik; n: kare sayısı (48 kHz)
    const SR = 48000;
    const aSrc = (a: number, b: number) => { const n = Math.round((b - a) * SR); if (n > 0) aops.push({ src: Math.round(a * SR), n }); };
    const aSil = (sec: number) => { const n = Math.round(sec * SR); if (n > 0) aops.push({ src: -1, n }); };

    let prevLast: HTMLCanvasElement | null = null;      // önceki klibin son karesi (solma için)
    const renderCard = (i: number) => { drawTitleCard(ctx, W, H, pl.clips[i].name, pl.clips[i].note, i, pl.clips.length); };
    const incoming = async (segIdx: number): Promise<HTMLCanvasElement> => {
      const nx = plan.segs[segIdx + 1];
      if (nx && nx.kind === "card") renderCard(nx.clip);
      else { const c = pl.clips[plan.segs[segIdx].clip]; await seekTo(c.t0); drawPlayFrame(video.currentTime, "pl-in" + c.id); }
      return copyCanvas(cv);
    };

    for (let si = 0; si < plan.segs.length && !cancelled && !encErr; si++) {
      const seg = plan.segs[si];
      if (seg.kind === "card") {
        renderCard(seg.clip); const n = framesOf(seg.dur); forceKey = true;
        for (let k = 0; k < n; k++) { emit(seg.start + k * FD, FD); if (venc.encodeQueueSize > 6) await drain(); }
        aSil(seg.dur); prevLast = copyCanvas(cv); progress(seg.start + seg.dur);
      } else if (seg.kind === "fade") {
        const inc = await incoming(si), from = prevLast, n = framesOf(seg.dur); forceKey = true;
        for (let k = 0; k < n; k++) {
          const p = (k + 0.5) / n; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
          if (p < 0.5 && from) { ctx.globalAlpha = 1 - p * 2; ctx.drawImage(from, 0, 0); } else { ctx.globalAlpha = p * 2 - 1; ctx.drawImage(inc, 0, 0); }
          ctx.restore(); emit(seg.start + k * FD, FD); if (venc.encodeQueueSize > 6) await drain();
        }
        aSil(seg.dur); progress(seg.start + seg.dur);
      } else {
        const c = pl.clips[seg.clip], list = stopsIn(S.stops, c);
        forceKey = true; video.muted = true; video.playbackRate = 1;
        await seekTo(c.t0);
        const t0 = video.currentTime; let frameDur = FD, prevMT: number | null = null, lastMT = t0, acc = 0, sIdx = 0; const deltas: number[] = [];
        const freezes: { at: number; dur: number }[] = [];
        drawPlayFrame(t0, "pl" + c.id + "x0"); emit(seg.start, FD);
        const freeze = async (s: (typeof list)[number], mt: number) => {
          const n = Math.max(1, framesOf(s.hold));
          for (let k = 0; k < n && !cancelled; k++) { drawStopFrame(s, k * FD); emit(seg.start + (mt - c.t0) + acc + k * FD, FD); if (venc.encodeQueueSize > 6) await drain(); }
          freezes.push({ at: mt, dur: n * FD }); acc += n * FD;
        };
        while (sIdx < list.length && list[sIdx].t <= t0 + 1 / 60) await freeze(list[sIdx++], t0);
        const endT = c.t1;
        if (lastMT < endT - 1e-3) await new Promise<void>((resolve) => {
          let done = false, wd = 0;
          const finish = () => { if (done) return; done = true; clearInterval(wd); video.removeEventListener("ended", finish); video.pause(); resolve(); };
          let lastBeat = performance.now(); wd = window.setInterval(() => { if (performance.now() - lastBeat > 6000) finish(); }, 500);
          video.addEventListener("ended", finish);
          const onFrame = async (_n: number, meta: VideoFrameCallbackMetadata) => {
            if (done) return; lastBeat = performance.now();
            if (cancelled || encErr) { finish(); return; }
            const mt = meta.mediaTime;
            if (mt <= lastMT + 1e-4) { video.requestVideoFrameCallback(onFrame); return; }
            if (mt >= endT - 1e-4) { finish(); return; }
            if (prevMT != null) {
              const d = mt - prevMT;
              if (d > 0.002 && d < 0.2) { deltas.push(d); if (deltas.length > 30) deltas.shift(); frameDur = median(deltas); }
              if (deltas.length >= 5 && d > frameDur * 1.6 && video.playbackRate > 0.25) video.playbackRate = Math.max(0.25, video.playbackRate / 2);
            }
            prevMT = mt; progress(seg.start + (mt - c.t0) + acc);
            if (sIdx < list.length && mt >= list[sIdx].t - frameDur / 2) {
              video.pause(); await freeze(list[sIdx++], mt);
              if (cancelled) { finish(); return; }
              lastBeat = performance.now(); video.requestVideoFrameCallback(onFrame); video.play().catch(finish); return;
            }
            video.requestVideoFrameCallback(onFrame);
            drawPlayFrame(mt, "pl" + c.id + "x" + mt.toFixed(4));
            emit(seg.start + (mt - c.t0) + acc, frameDur); lastMT = mt;
            if (venc.encodeQueueSize > 6) { video.pause(); await drain(); if (!cancelled && !done) video.play().catch(finish); }
          };
          video.requestVideoFrameCallback(onFrame); video.play().catch(finish);
        });
        // aralığın sonuna kadar kalan duraklar (son kareden sonra)
        while (sIdx < list.length && !cancelled) { const s = list[sIdx++]; await freeze(s, Math.min(s.t, endT)); }
        prevLast = copyCanvas(cv);
        // ses: klibin kaynak aralığı, donma anlarında sessizlik
        if (asel && audioBuf) { let cur = c.t0; for (const f of freezes) { const at = Math.max(cur, Math.min(endT, f.at)); aSrc(cur, at); cur = at; aSil(f.dur); } aSrc(cur, endT); }
        progress(seg.start + seg.dur);
      }
    }
    video.muted = wasMuted; video.playbackRate = 1; video.pause();
    if (cancelled) throw new Error("cancel");
    await venc.flush(); venc.close(); if (encErr) throw encErr;
    if (asel && audioBuf) {
      setRec("Ses işleniyor", null, 92);
      let aErr: Error | null = null;
      const aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { aErr = e; } });
      aenc.configure(asel.cfg);
      const totalSrc = audioBuf.length, chans = [...Array(ch)].map((_, i) => audioBuf.getChannelData(i)); let outFrames = 0;
      for (const op of aops) {
        for (let off = 0; off < op.n; off += 4800) {
          const m = Math.min(4800, op.n - off), data = new Float32Array(m * ch);
          if (op.src >= 0) for (let c = 0; c < ch; c++) { const a = op.src + off, seg = chans[c].subarray(Math.min(a, totalSrc), Math.min(a + m, totalSrc)); data.set(seg, c * m); }
          const ad = new AudioData({ format: "f32-planar", sampleRate: SR, numberOfFrames: m, numberOfChannels: ch, timestamp: Math.round((outFrames * 1e6) / SR), data });
          aenc.encode(ad); ad.close(); outFrames += m;
        }
      }
      await aenc.flush(); aenc.close(); if (aErr) throw aErr;
    }
    setRec("Dosya yazılıyor", null, 98);
    muxer.finalize();
    const blob = new Blob([muxer.target.buffer], { type: "video/mp4" });
    $("recBox").hidden = true; setExportCancel(null); renderAll(); updateTimeline();
    if (vsel.mux !== "avc") toast("Bu tarayıcı H.264 desteklemediği için VP9 MP4 üretildi");
    await platform.deliverFile(`${safeName(pl.name)}_playlist.mp4`, blob, null);
    (window as unknown as { __plExport?: unknown }).__plExport = { plan: total, clips: pl.clips.length, bytes: blob.size, list: K.st.active };
  } catch (err) {
    $("recBox").hidden = true; setExportCancel(null); video.muted = wasMuted; video.playbackRate = 1; video.pause();
    renderAll(); updateTimeline();
    const e = err as Error | undefined;
    toast(e && e.message === "cancel" ? "Dışa aktarma iptal edildi" : "Dışa aktarma başarısız oldu: " + ((e && e.message) || "bilinmeyen hata"));
  }
}
