import { S } from "../core/state";
import { recomputeStopMasks } from "../video/stops";
import { render } from "./overlay";
import { invalidateFrameMask } from "./frame-mask";
import { boxBlur } from "./blur";

/** Çim ölçütü (HSV): çim renkli pikseller 1, diğerleri 0. Durak karesi ve oynatma karesi maskesi aynı ölçütü kullanır. */
export function grassField(d: Uint8ClampedArray, W: number, H: number, sens: number): Float32Array {
  const w = (sens - 50) / 50; // -1 .. 1
  const hMin = 70 - 18 * w, hMax = 172 + 18 * w, sMin = 0.15 - 0.08 * w, vMin = 0.1 - 0.05 * w;
  const m = new Float32Array(W * H);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255;
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), c = mx - mn;
    if (mx < vMin || c === 0) continue;
    const s = c / mx; if (s < sMin) continue;
    let h: number;
    if (mx === r) h = 60 * (((gg - b) / c) % 6); else if (mx === gg) h = 60 * ((b - r) / c + 2); else h = 60 * ((r - gg) / c + 4);
    if (h < 0) h += 360;
    if (h >= hMin && h <= hMax) m[j] = 1;
  }
  return m;
}

/** Çim maskesi (keying): çim renkli pikseller 1, diğerleri 0. "Yerde" çizimler bu maskeyle kesilir, oyuncular üstte kalır. */
export function computeMask() {
  if (!S.img) return;
  const W = S.cv.width, H = S.cv.height;
  const t = document.createElement("canvas"); t.width = W; t.height = H;
  const g = t.getContext("2d", { willReadFrequently: true })!; g.drawImage(S.img, 0, 0, W, H);
  const id = g.getImageData(0, 0, W, H);
  let m = grassField(id.data, W, H, S.sens);
  // gürültü temizliği: küçük kutu bulanıklığı + eşik, sonra yumuşak kenar
  const rad = Math.max(1, Math.round(W / 900));
  m = boxBlur(m, W, H, rad); for (let j = 0; j < m.length; j++) m[j] = m[j] > 0.5 ? 1 : 0;
  m = boxBlur(m, W, H, 1);
  const out = g.createImageData(W, H), od = out.data, pv = g.createImageData(W, H), pd = pv.data;
  for (let j = 0, i = 0; j < m.length; j++, i += 4) {
    od[i] = od[i + 1] = od[i + 2] = 255; od[i + 3] = Math.round(m[j] * 255);
    pd[i] = 255; pd[i + 1] = 40; pd[i + 2] = 90; pd[i + 3] = Math.round((1 - m[j]) * 120);
  }
  S.maskCanvas = document.createElement("canvas"); S.maskCanvas.width = W; S.maskCanvas.height = H; S.maskCanvas.getContext("2d")!.putImageData(out, 0, 0);
  S.maskPreview = document.createElement("canvas"); S.maskPreview.width = W; S.maskPreview.height = H; S.maskPreview.getContext("2d")!.putImageData(pv, 0, 0);
}

let maskTimer: ReturnType<typeof setTimeout>;
export function scheduleMask() {
  clearTimeout(maskTimer);
  maskTimer = setTimeout(() => { invalidateFrameMask(); if (S.videoMode) recomputeStopMasks(); else computeMask(); render(); }, 120);
}
