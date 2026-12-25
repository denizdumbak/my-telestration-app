// Oynatma listesini tek MP4 olarak dışa aktarır (WebCodecs, kare kare). Her klip kaynaktan kendi aralığıyla alınır; aralıktaki
// duraklar donar ve anlatılır, aralık çizimleri oynarken görünür; klipler arasına başlık kartı ve solma geçişi girer.
import { Muxer } from "mp4-muxer";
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
import { type AudioTrackInfo, type ByteSource, decodeAudioRange, readAudioTrack, urlSource } from "../video/mp4audio";
import { type VideoTrackInfo, decodeVideoRange, readVideoTrack } from "../video/mp4video";
import { openSink } from "../export/sink";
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


// ---------- kalite, hız, tahmin ----------
export type Quality = "high" | "mid" | "low";
export const QUALITY_LABEL: Record<Quality, string> = { high: "Yüksek (kaynak çözünürlüğü)", mid: "Orta (en çok 720p, 4 Mbps)", low: "Düşük (en çok 540p, 2 Mbps)" };
export const X = { quality: "high" as Quality, fast: true };
export function loadExportPrefs() { const q = platform.prefs.get("tac-plq"); if (q === "high" || q === "mid" || q === "low") X.quality = q; X.fast = platform.prefs.get("tac-plfast") !== "0"; }
export function setExportPrefs(q: Quality, fast: boolean) { X.quality = q; X.fast = fast; platform.prefs.set("tac-plq", q); platform.prefs.set("tac-plfast", fast ? "1" : "0"); }
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
/** Çıktı boyutu ve video bit hızı. Yüksek: kaynak boyutu, en az 8 Mbps (eski davranış). */
export function qualityParams(W: number, H: number, q: Quality): { w: number; h: number; bitrate: number } {
  if (q === "high") return { w: W, h: H, bitrate: Math.max(8e6, Math.min(40e6, Math.round(W * H * 30 * 0.26))) };
  const maxH = q === "mid" ? 720 : 540, k = Math.min(1, maxH / H);
  return { w: even(W * k), h: even(H * k), bitrate: q === "mid" ? 4e6 : 2e6 };
}
/** Tahmin: çıktı süresi, dosya boyutu ve işlem süresi (hızlı kipte ~1,6 kat hızlı varsayılır; kare kaçarsa otomatik yavaşlar). */
export function exportEstimate(pl: Playlist, W: number, H: number): { outSec: number; bytes: number; wallSec: number } {
  const outSec = planOf(pl).total, q = qualityParams(W, H, X.quality);
  return { outSec, bytes: Math.round(outSec * (q.bitrate + 192000) / 8), wallSec: outSec / (X.fast ? 4 : 1) + pl.clips.length * 0.8 };
}
export const fmtBytes = (n: number) => (n >= 1e9 ? (n / 1e9).toFixed(2) + " GB" : (n / 1e6).toFixed(0) + " MB");
export const fmtDur = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} sa ${Math.round((s % 3600) / 60)} dk` : s >= 60 ? `${Math.floor(s / 60)} dk ${Math.round(s % 60)} sn` : `${Math.round(s)} sn`);

/** Kaynağın ses izini klip aralığı kadar okuyabilmek için bayt kaynağı (dosya ya da Range destekli URL). */
async function audioSource(): Promise<ByteSource | null> {
  const f = S.videoFile as unknown as Blob | null;
  if (f && typeof (f as Blob).slice === "function" && typeof (f as Blob).size === "number") return f as Blob;
  return S.videoUrl ? urlSource(S.videoUrl) : null;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function exportPlaylist(pl: Playlist): Promise<void> {
  if (!S.videoMode || !video.duration) { toast("Önce videoyu yükle"); return; }
  if (!pl.clips.length) { toast("Listede klip yok"); return; }
  if (!hasWebCodecs()) { toast("Oynatma listesi MP4 çıktısı için WebCodecs destekli bir tarayıcı gerekir (Chrome, Edge ya da masaüstü uygulaması)"); return; }
  // kaydetme penceresi ilk iş (tarayıcı kullanıcı tıklamasını ister); dosya diske akıtılır
  let sink; try { sink = await openSink(`${safeName(pl.name)}_playlist.mp4`); } catch (e) { toast("Kaydedilecek yer açılamadı: " + ((e as Error).message || "bilinmeyen hata")); return; }
  if (!sink) { toast("Dışa aktarma iptal edildi"); return; }
  stopEngine(); exitStop();
  const cv = S.cv, ctx = S.ctx, W = cv.width, H = cv.height;
  const plan = planOf(pl); const total = plan.total;
  const qp = qualityParams(W, H, X.quality), est = exportEstimate(pl, W, H);
  const startedAt = performance.now(); let cancelled = false; setExportCancel(() => { cancelled = true; });
  $("recBox").hidden = false;
  setRec("Oynatma listesi hazırlanıyor", `${pl.clips.length} klip · ${fmtDur(total)} · tahmini dosya ${fmtBytes(est.bytes)}, süre ~${fmtDur(est.wallSec)}${sink.streaming ? "" : " · bu tarayıcı diske akıtamıyor, dosya bellekte toplanır"}. Bu sekmeyi açık tut.`, 0);
  const wasMuted = video.muted; const warns: string[] = [];
  try {
    // --- ses: yalnızca klip aralıkları okunur (tüm maç belleğe alınmaz) ---
    let track: AudioTrackInfo | null = null, asrc: ByteSource | null = null, whole: AudioBuffer | null = null;
    asrc = await audioSource();
    if (asrc) { track = await readAudioTrack(asrc); if (track) { try { const ok = await AudioDecoder.isConfigSupported({ codec: track.codec, sampleRate: track.sampleRate, numberOfChannels: track.channels, ...(track.description ? { description: track.description } : {}) }); if (!ok.supported) track = null; } catch (_) { track = null; } } }
    if (!track) {
      const sz = (S.videoFile as unknown as { size?: number } | null)?.size ?? Infinity;
      if (sz < 400 * 1024 * 1024) whole = await decodeSourceAudio();   // küçük, MP4 olmayan dosyalar: eski yöntem
      if (!whole) warns.push("Kaynağın sesi okunamadı (MP4/AAC dışı ya da çok büyük dosya): çıktı sessiz");
    }
    // --- görüntü: H.264 MP4 ise kareler doğrudan çözülür (gerçek zamandan hızlı); olmazsa klip gerçek zamanda oynatılır ---
    let vtrack: VideoTrackInfo | null = null;
    if (X.fast && asrc) {
      vtrack = await readVideoTrack(asrc);
      if (vtrack) { try { const ok = await VideoDecoder.isConfigSupported({ codec: vtrack.codec, description: vtrack.description, codedWidth: vtrack.width, codedHeight: vtrack.height }); if (!ok.supported) vtrack = null; } catch (_) { vtrack = null; } }
    }
    let decoded = 0, realtime = 0;
    const ch = track ? Math.min(2, track.channels) : whole ? Math.min(2, whole.numberOfChannels) : 0;
    const SR = track ? track.sampleRate : 48000;
    let asel = ch ? await pickAudioCodec(ch, SR) : null;
    if (ch && !asel && SR !== 48000) { asel = await pickAudioCodec(ch, 48000); }   // yeniden örnekleme gerekirse
    if (ch && !asel) warns.push("Ses kodlayıcı yok: çıktı sessiz");
    const OSR = asel ? (asel.cfg.sampleRate as number) : SR;
    const vsel = await pickVideoCodec(qp.w, qp.h, qp.bitrate);
    if (!vsel) throw new Error("Bu tarayıcı MP4 kodlamayı desteklemiyor");
    const muxer = new Muxer({
      target: sink.target, video: { codec: vsel.mux, width: qp.w, height: qp.h },
      audio: asel ? { codec: asel.mux, sampleRate: OSR, numberOfChannels: ch } : undefined, fastStart: sink.streaming ? false : "in-memory", firstTimestampBehavior: "offset",
    } as never);
    let encErr: Error | null = null;
    const venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { encErr = e; } });
    venc.configure(vsel.cfg);
    const scaled = qp.w !== W || qp.h !== H; const oc = scaled ? document.createElement("canvas") : cv; if (scaled) { oc.width = qp.w; oc.height = qp.h; }
    const octx = scaled ? oc.getContext("2d")! : null; if (octx) octx.imageSmoothingQuality = "high";
    let lastKey = -1e9, forceKey = true;
    const emit = (ts: number, dur: number) => {
      if (octx) octx.drawImage(cv, 0, 0, qp.w, qp.h);
      const vf = new VideoFrame(oc, { timestamp: Math.round(ts * 1e6), duration: Math.round(dur * 1e6) });
      const key = forceKey || ts - lastKey >= 2; if (key) lastKey = ts; forceKey = false;
      venc.encode(vf, { keyFrame: key }); vf.close();
    };
    const drain = async () => { while (venc.encodeQueueSize > 6 && !encErr) await sleep(4); };
    let curClip = 0;
    const progress = (outT: number) => {
      const frac = Math.min(0.98, outT / Math.max(total, 0.1)), el = (performance.now() - startedAt) / 1000;
      const eta = frac > 0.02 ? el * (1 - frac) / frac : null;
      setRec("Oynatma listesi hazırlanıyor", `Klip ${curClip + 1}/${pl.clips.length}${eta != null ? " · kalan ~" + fmtDur(eta) : ""} · tahmini dosya ${fmtBytes(est.bytes)}`, Math.round(frac * 100));
    };
    // --- ses kodlama: her segment bitince kendi sesi yazılır (video ve ses dosyada iç içe) ---
    let aenc: AudioEncoder | null = null, aErr: Error | null = null, aOut = 0;
    if (asel) { aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { aErr = e; } }); aenc.configure(asel.cfg); }
    const resample = (a: Float32Array, n: number) => { if (a.length === n) return a; const o = new Float32Array(n); const k = a.length / n; for (let i = 0; i < n; i++) { const x = i * k, i0 = Math.floor(x), f = x - i0; o[i] = (a[i0] || 0) * (1 - f) + (a[Math.min(i0 + 1, a.length - 1)] || 0) * f; } return o; };
    /** Çıktı zamanı endSec'e kadar ses ekler. planar yoksa sessizlik. planar uzunluğu OSR'ye göre kaynak hızında gelir. */
    const aPush = async (endSec: number, planar: Float32Array[] | null) => {
      if (!aenc) return; const want = Math.round(endSec * OSR) - aOut; if (want <= 0) return;
      const chans = planar ? planar.map((p) => resample(p, want)) : null;
      for (let off = 0; off < want; off += 4800) {
        const m = Math.min(4800, want - off), data = new Float32Array(m * ch);
        if (chans) for (let c = 0; c < ch; c++) data.set(chans[c].subarray(off, off + m), c * m);
        const ad = new AudioData({ format: "f32-planar", sampleRate: OSR, numberOfFrames: m, numberOfChannels: ch, timestamp: Math.round((aOut * 1e6) / OSR), data });
        aenc.encode(ad); ad.close(); aOut += m;
        while (aenc.encodeQueueSize > 24 && !aErr) await sleep(2);
      }
    };
    const srcAudio = async (a: number, b: number): Promise<Float32Array[] | null> => {
      try {
        if (track && asrc) return await decodeAudioRange(asrc, track, a, b, ch);
        if (whole) { const n = Math.round((b - a) * whole.sampleRate); return [...Array(ch)].map((_, c) => whole!.getChannelData(c).slice(Math.round(a * whole!.sampleRate), Math.round(a * whole!.sampleRate) + n)); }
      } catch (_) { if (!warns.some((w) => w.startsWith("Bazı"))) warns.push("Bazı kliplerin sesi okunamadı: o bölümler sessiz"); }
      return null;
    };

    let prevLast: HTMLCanvasElement | null = null;      // önceki klibin son karesi (solma için)
    const renderCard = (i: number) => { drawTitleCard(ctx, W, H, pl.clips[i].name, pl.clips[i].note, i, pl.clips.length); };
    const incoming = async (segIdx: number): Promise<HTMLCanvasElement> => {
      const nx = plan.segs[segIdx + 1];
      if (nx && nx.kind === "card") renderCard(nx.clip);
      else { const c = pl.clips[plan.segs[segIdx].clip]; await seekTo(c.t0); drawPlayFrame(video.currentTime, "pl-in" + c.id); }
      return copyCanvas(cv);
    };

    for (let si = 0; si < plan.segs.length && !cancelled && !encErr && !aErr; si++) {
      const seg = plan.segs[si];
      if (seg.kind === "card") {
        curClip = seg.clip; renderCard(seg.clip); const n = framesOf(seg.dur); forceKey = true;
        for (let k = 0; k < n; k++) { emit(seg.start + k * FD, FD); if (venc.encodeQueueSize > 6) await drain(); }
        await aPush(seg.start + seg.dur, null); prevLast = copyCanvas(cv); progress(seg.start + seg.dur);
      } else if (seg.kind === "fade") {
        curClip = seg.clip; const inc = await incoming(si), from = prevLast, n = framesOf(seg.dur); forceKey = true;
        for (let k = 0; k < n; k++) {
          const p = (k + 0.5) / n; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
          if (p < 0.5 && from) { ctx.globalAlpha = 1 - p * 2; ctx.drawImage(from, 0, 0); } else { ctx.globalAlpha = p * 2 - 1; ctx.drawImage(inc, 0, 0); }
          ctx.restore(); emit(seg.start + k * FD, FD); if (venc.encodeQueueSize > 6) await drain();
        }
        await aPush(seg.start + seg.dur, null); progress(seg.start + seg.dur);
      } else {
        curClip = seg.clip;
        const c = pl.clips[seg.clip], list = stopsIn(S.stops, c);
        forceKey = true; video.muted = true; video.playbackRate = 1;
        let frameDur = FD, prevMT: number | null = null, lastMT = -1, acc = 0, sIdx = 0; const deltas: number[] = [];
        const freezes: { at: number; dur: number }[] = [];
        const endT = c.t1;
        const freeze = async (s: (typeof list)[number], mt: number) => {
          const n = Math.max(1, framesOf(s.hold));
          for (let k = 0; k < n && !cancelled; k++) { drawStopFrame(s, k * FD); emit(seg.start + (mt - c.t0) + acc + k * FD, FD); if (venc.encodeQueueSize > 6) await drain(); }
          freezes.push({ at: mt, dur: n * FD }); acc += n * FD;
        };
        // 1) hızlı yol: kareleri VideoDecoder ile doğrudan çöz (ekran yenilemesine bağlı değil)
        let handled = false;
        if (vtrack && asrc) {
          let first = true;
          const clipFrames = async (f: VideoFrame, mt: number): Promise<boolean> => {
            if (cancelled || encErr || aErr) return false;
            if (mt <= lastMT + 1e-4) return true;
            if (first) { first = false; while (sIdx < list.length && list[sIdx].t <= c.t0 + 1 / 60) await freeze(list[sIdx++], c.t0); }
            if (prevMT != null) { const d = mt - prevMT; if (d > 0.002 && d < 0.2) { deltas.push(d); if (deltas.length > 30) deltas.shift(); frameDur = median(deltas); } }
            prevMT = mt; progress(seg.start + Math.max(0, mt - c.t0) + acc);
            while (sIdx < list.length && mt >= list[sIdx].t - frameDur / 2) await freeze(list[sIdx++], mt);
            if (cancelled) return false;
            drawPlayFrame(mt, "pl" + c.id + "x" + mt.toFixed(4), f);
            emit(Math.max(seg.start, seg.start + (mt - c.t0) + acc), frameDur); lastMT = mt;
            if (venc.encodeQueueSize > 6) await drain();
            return true;
          };
          try { const r = await decodeVideoRange(asrc, vtrack, c.t0, endT, clipFrames); handled = r.frames > 0 || lastMT >= 0; if (handled) decoded++; }
          catch (_) { handled = lastMT >= 0 ? true : false; if (!handled) warns.push("Bazı kliplerde hızlı kod çözme başarısız oldu: gerçek zamanlı işlendi"); else throw _; }
        }
        // 2) yedek yol: klibi gerçek zamanda oynat, her sunulan kareyi yakala
        if (!handled) {
          realtime++; lastMT = -1; prevMT = null; deltas.length = 0; sIdx = 0; acc = 0; freezes.length = 0;
          await seekTo(c.t0);
          const t0 = video.currentTime; lastMT = t0;
          drawPlayFrame(t0, "pl" + c.id + "x0"); emit(seg.start, FD);
          while (sIdx < list.length && list[sIdx].t <= t0 + 1 / 60) await freeze(list[sIdx++], t0);
          if (lastMT < endT - 1e-3) await new Promise<void>((resolve) => {
            let done = false, wd = 0;
            const finish = () => { if (done) return; done = true; clearInterval(wd); video.removeEventListener("ended", finish); video.pause(); resolve(); };
            let lastBeat = performance.now(); wd = window.setInterval(() => { if (performance.now() - lastBeat > 8000) finish(); }, 500);
            video.addEventListener("ended", finish);
            const onFrame = async (_n: number, meta: VideoFrameCallbackMetadata) => {
              if (done) return; lastBeat = performance.now();
              if (cancelled || encErr || aErr) { finish(); return; }
              const mt = meta.mediaTime;
              if (mt <= lastMT + 1e-4) { video.requestVideoFrameCallback(onFrame); return; }
              if (mt >= endT - 1e-4) { finish(); return; }
              if (prevMT != null) {
                const d = mt - prevMT;
                if (d > 0.002 && d < 0.2) { deltas.push(d); if (deltas.length > 30) deltas.shift(); frameDur = median(deltas); }
                if (deltas.length >= 5 && d > frameDur * 1.6 && video.playbackRate > 0.25) video.playbackRate = Math.max(0.25, video.playbackRate / 2);   // kare kaçtıysa yavaşlat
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
        }
        // aralığın sonuna kadar kalan duraklar (son kareden sonra)
        while (sIdx < list.length && !cancelled) { const s = list[sIdx++]; await freeze(s, Math.min(s.t, endT)); }
        prevLast = copyCanvas(cv);
        // ses: klibin kaynak aralığı (yalnızca o aralık çözülür), donma anlarında sessizlik; segment bitince yazılır
        if (asel) {
          let cur = c.t0, outAt = seg.start;
          for (const f of freezes) {
            const at = Math.max(cur, Math.min(endT, f.at));
            if (at > cur) { outAt += at - cur; await aPush(outAt, await srcAudio(cur, at)); }
            outAt += f.dur; await aPush(outAt, null); cur = at;
          }
          if (endT > cur) { outAt += endT - cur; await aPush(outAt, await srcAudio(cur, endT)); }
          await aPush(seg.start + seg.dur, null);
        }
        progress(seg.start + seg.dur);
      }
    }
    video.muted = wasMuted; video.playbackRate = 1; video.pause();
    if (cancelled) throw new Error("cancel");
    setRec("Dosya yazılıyor", "Kodlayıcılar boşaltılıyor", 98);
    await venc.flush(); venc.close(); if (encErr) throw encErr;
    if (aenc) { await aenc.flush(); aenc.close(); if (aErr) throw aErr; }
    muxer.finalize();
    const where = await sink.close();
    $("recBox").hidden = true; setExportCancel(null); renderAll(); updateTimeline();
    if (vsel.mux !== "avc") warns.push("Bu tarayıcı H.264 desteklemediği için VP9 MP4 üretildi");
    const secs = (performance.now() - startedAt) / 1000;
    toast(`Kaydedildi: ${where} · ${fmtDur(total)} · işlem ${fmtDur(secs)}` + (warns.length ? " · " + warns.join(" · ") : ""));
    (window as unknown as { __plExport?: unknown }).__plExport = { plan: total, clips: pl.clips.length, secs, streaming: sink.streaming, quality: X.quality, fast: X.fast, audio: asel ? (track ? "slice" : "whole") : "none", video: vtrack ? "decoder" : "realtime", clipsDecoded: decoded, clipsRealtime: realtime, warns, list: K.st.active };
  } catch (err) {
    await sink.abort().catch(() => {});
    $("recBox").hidden = true; setExportCancel(null); video.muted = wasMuted; video.playbackRate = 1; video.pause();
    renderAll(); updateTimeline();
    const e = err as Error | undefined;
    toast(e && e.message === "cancel" ? "Dışa aktarma iptal edildi" : "Dışa aktarma başarısız oldu: " + ((e && e.message) || "bilinmeyen hata"));
  }
}
