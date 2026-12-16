import { S } from "../core/state";
import { video } from "../video/element";
import { boxBlur } from "./blur";
import { grassField } from "./mask";

// Oynayan videonun her karesi için çim maskesi: düşük çözünürlükte hesaplanır (LW piksel genişlik), çizimde büyütülür.
// Kare anahtarıyla önbelleğe alınır: aynı karede (60 Hz ekranda 30 fps videonun iki çizimi, duraklatılmış önizleme) yeniden hesaplanmaz.
const LW = 320;
let small: HTMLCanvasElement | null = null, sg: CanvasRenderingContext2D | null = null;
let out: HTMLCanvasElement | null = null, og: CanvasRenderingContext2D | null = null, img: ImageData | null = null;
let cacheKey = "", cacheSens = -1;
export const frameMaskStats = { computed: 0 };

export function invalidateFrameMask() { cacheKey = ""; }
video.addEventListener("seeked", invalidateFrameMask);
video.addEventListener("loadeddata", invalidateFrameMask);

/** Tuvalde şu an çizili (yalnızca video karesi içeren) görüntünün maskesi (alfa kanalında 1 = çim). key aynıysa önbellekten döner.
 *  Kaynak olarak videonun kendisi yerine tuval kullanılır: kare zaten çizilmiştir, yeniden çözüp ölçeklemek pahalıdır. */
export function getFrameMask(key: string): HTMLCanvasElement | null {
  if (!video.videoWidth || !video.videoHeight) return null;
  if (out && key === cacheKey && S.sens === cacheSens) return out;
  const W = LW, H = Math.max(2, Math.round((LW * video.videoHeight) / video.videoWidth));
  if (!small || small.width !== W || small.height !== H) {
    small = document.createElement("canvas"); small.width = W; small.height = H; sg = small.getContext("2d", { willReadFrequently: true })!;
    out = document.createElement("canvas"); out.width = W; out.height = H; og = out.getContext("2d")!; img = og.createImageData(W, H);
  }
  sg!.drawImage(S.cv, 0, 0, W, H);
  let m = grassField(sg!.getImageData(0, 0, W, H).data, W, H, S.sens);
  m = boxBlur(m, W, H, 1); for (let j = 0; j < m.length; j++) m[j] = m[j] > 0.5 ? 1 : 0;   // küçük çözünürlükte tek temizlik geçişi; kenar büyütülürken yumuşar
  const od = img!.data;
  for (let j = 0, i = 0; j < m.length; j++, i += 4) { od[i] = od[i + 1] = od[i + 2] = 255; od[i + 3] = Math.round(m[j] * 255); }
  og!.putImageData(img!, 0, 0);
  cacheKey = key; cacheSens = S.sens; frameMaskStats.computed++;
  return out;
}
