import { S } from "../core/state";
import { TOL } from "../core/constants";
import { drawRangeLayer, drawScene } from "../render/motion";
import { stopProgress } from "../render/stop-progress";
import { bbox } from "../render/draw";
import { renderAll } from "../render/overlay";
import { ensureAudio, video } from "./element";
import { commitStop, enterStop, exitStop } from "./stops";
import { updateTimeline } from "./timeline";
import type { Rec, Stop } from "../core/types";

/** Bir durağı t = el saniyesindeki hâliyle tuvale çizer (önizleme ve dışa aktarma aynı fonksiyonu kullanır).
 *  Arkada, durağın anında görünen aralık çizimleri bulunur (girişleri donma süresince tamamlanır). */
export function drawStopFrame(s: Stop, el: number) {
  const keep = { objects: S.objects, img: S.img, maskCanvas: S.maskCanvas };
  S.objects = s.objects; S.img = s.frame; S.maskCanvas = s.mask;
  bbox.clear(); S.ctx.clearRect(0, 0, S.cv.width, S.cv.height);
  try {
    S.ctx.drawImage(s.frame, 0, 0, S.cv.width, S.cv.height);
    drawRangeLayer(S.ctx, s.t, { animate: true, mask: s.mask, frozenEl: el });
    drawScene(S.ctx, false, { ...stopProgress(s, el), mask: s.mask });
  } finally { S.objects = keep.objects; S.img = keep.img; S.maskCanvas = keep.maskCanvas; }
}
/** Oynayan videonun t anındaki karesini aralık çizimleriyle birlikte tuvale çizer (oynatma ve MP4 dışa aktarma). maskKey: kare maskesi önbelleği. */
export function drawPlayFrame(t: number, maskKey?: string, src?: CanvasImageSource) {
  const g = S.ctx, W = S.cv.width, H = S.cv.height;
  (window as unknown as { __lastDrawT?: number }).__lastDrawT = t;   // test kancası: tuvalde şu an hangi kare var
  g.drawImage(src || video, 0, 0, W, H);       // src: çözülmüş kare (dışa aktarma); yoksa video öğesi. Video tuvali tamamen kaplar; ayrıca temizlemek gerekmez (1080p'de ~1 ms)
  drawRangeLayer(g, t, { animate: true, maskKey: maskKey || "f" + Math.floor(t * 15) });
}

/** Sunum için sınırlı oynatma: yalnızca [t0, t1) aralığı oynar, aralıktaki duraklar donar. waitStops: durakta Boşluk/→ ile devam edilene kadar beklenir. */
export interface ClipRun { t0: number; t1: number; waitStops: boolean; onEnd: () => void }
/** Durakta bekleyen sunumu devam ettirir; bekleyen durak yoksa false. */
export function releaseStop(): boolean {
  const e = S.engine;
  if (!e || !e.frozen) return false; e.release = true; return true;
}
export function startEngine(opts: { rec?: Rec; clip?: ClipRun } = {}) {
  if (!S.videoMode || !video.duration || S.engine) return;
  ensureAudio(); exitStop();
  video.playbackRate = opts.rec ? 1 : S.speed;
  if (video.currentTime >= video.duration - TOL && !opts.rec) video.currentTime = 0;
  const clip = opts.clip;
  const list = [...S.stops].filter((x) => !clip || (x.t >= clip.t0 - 1e-3 && x.t < clip.t1 - 1e-3)).sort((a, b) => a.t - b.t);
  const done = new Set(list.filter((x) => x.t < video.currentTime - TOL).map((x) => x.id));
  const engine = { list, done, frozen: null as { stop: Stop; start: number } | null, rec: opts.rec || null, raf: 0, release: false };
  S.engine = engine;
  // Aralık çizimleri varken tuval yalnızca yeni bir video karesi sunulduğunda yeniden çizilir (giriş/çıkış animasyonu dahil);
  // konum ve motion, o karenin gerçek zamanıyla (mediaTime) hesaplanır: takip ile video aynı karede kalır, 60 Hz ekranda iş yarıya iner.
  const rvfc = "requestVideoFrameCallback" in video;
  let newFrame = true, frameT = video.currentTime;
  const onVF = (_n: number, meta: VideoFrameCallbackMetadata) => { if (S.engine !== engine) return; newFrame = true; frameT = meta.mediaTime; video.requestVideoFrameCallback(onVF); };
  if (rvfc) video.requestVideoFrameCallback(onVF);
  const step = (now: number) => {
    if (S.engine !== engine) return;
    if (engine.frozen) {
      const f = engine.frozen, el = (now - f.start) / 1000;
      drawStopFrame(f.stop, el);
      if (clip && clip.waitStops ? engine.release : el >= f.stop.hold) {
        engine.release = false;
        engine.done.add(f.stop.id); engine.frozen = null;
        if (video.currentTime >= video.duration - 0.05) { finishEngine(); return; }
        if (clip && video.currentTime >= clip.t1 - 0.02) { haltEngine(); clip.onEnd(); return; }
        video.play().catch(() => {});
      }
    } else {
      const nx = engine.list.find((x) => !engine.done.has(x.id));
      if (clip && !nx && video.currentTime >= clip.t1 - 0.02) { haltEngine(); clip.onEnd(); return; }
      if (nx && video.currentTime >= nx.t - TOL) { video.pause(); engine.frozen = { stop: nx, start: now }; drawStopFrame(nx, 0); }
      else {
        if (!(rvfc && S.rangeObjs.length) || newFrame) { const t0 = performance.now(); drawPlayFrame(newFrame ? frameT : video.currentTime); const dt = (window as unknown as { __dt?: number[] }).__dt; if (dt) dt.push(performance.now() - t0); newFrame = false; }   // __dt: ölçüm kancası (testler)
        if (video.ended || (video.paused && video.currentTime >= video.duration - 0.05)) { if (clip) { haltEngine(); clip.onEnd(); } else finishEngine(); return; }
      }
    }
    if (engine.rec) engine.rec.onProgress();
    updateTimeline(true);
    engine.raf = requestAnimationFrame(step);
  };
  const first = list.find((x) => !done.has(x.id));
  if (!(first && video.currentTime >= first.t - TOL)) video.play().catch(() => {});
  engine.raf = requestAnimationFrame(step);
  updateTimeline();
}
function haltEngine(): Rec | null {
  if (!S.engine) return null;
  cancelAnimationFrame(S.engine.raf); video.pause();
  const rec = S.engine.rec; S.engine = null; return rec;
}
export function stopEngine() { const rec = haltEngine(); if (rec) rec.cancel(); if (S.videoMode) { renderAll(); updateTimeline(); } }
function finishEngine() {
  const rec = haltEngine(); if (rec) rec.finish();
  if (!rec && S.loop && S.videoMode) { video.currentTime = 0; startEngine(); return; }   // döngü: baştan oynat
  renderAll(); updateTimeline();
}
export function previewStop(s: Stop) {
  if (S.engine) return;
  commitStop(); const t0 = performance.now();
  const engine = { raf: 0, rec: null, preview: true };
  S.engine = engine;
  const stepP = (now: number) => {
    if (S.engine !== engine) return;
    const el = (now - t0) / 1000; drawStopFrame(s, el);
    if (el < s.hold) engine.raf = requestAnimationFrame(stepP); else { S.engine = null; enterStop(s); }
  };
  engine.raf = requestAnimationFrame(stepP);
}
