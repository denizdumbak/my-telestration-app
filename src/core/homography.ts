// Homografi (düzlemsel perspektif dönüşümü): normalize edilmiş DLT, 3x3 yardımcıları.
// Matrisler satır sıralı 9 elemanlı dizidir; nokta dönüşümü [x, y] -> [x', y'].
export type Pt = [number, number];
export type Mat3 = number[];

export const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** H ile noktayı dönüştürür. Sonsuza (w≈0) ya da kameranın arkasına düşen noktada null. */
export function applyH(H: Mat3, p: Pt): Pt | null {
  const w = H[6] * p[0] + H[7] * p[1] + H[8];
  if (!isFinite(w) || Math.abs(w) < 1e-12) return null;
  const x = (H[0] * p[0] + H[1] * p[1] + H[2]) / w, y = (H[3] * p[0] + H[4] * p[1] + H[5]) / w;
  return isFinite(x) && isFinite(y) ? [x, y] : null;
}
/** w işaretini de verir (negatif: nokta kameranın arkasında). */
export function wOf(H: Mat3, p: Pt): number { return H[6] * p[0] + H[7] * p[1] + H[8]; }

export const mul3 = (a: Mat3, b: Mat3): Mat3 => {
  const r = new Array<number>(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) r[i * 3 + j] += a[i * 3 + k] * b[k * 3 + j];
  return r;
};
export function invert3(m: Mat3): Mat3 | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!isFinite(det) || Math.abs(det) < 1e-300) return null;
  const s = 1 / det;
  return [A * s, -(b * i - c * h) * s, (b * f - c * e) * s, B * s, (a * i - c * g) * s, -(a * f - c * d) * s, C * s, -(a * h - b * g) * s, (a * e - b * d) * s];
}
const normalizeH = (H: Mat3): Mat3 => { const s = Math.abs(H[8]) > 1e-12 ? 1 / H[8] : 1 / (Math.hypot(...H) || 1); return H.map((v) => v * s); };

/** Hartley normalizasyonu: ağırlık merkezi 0'a, ortalama uzaklık √2'ye. */
function normalization(pts: Pt[]): { T: Mat3; pts: Pt[] } {
  let cx = 0, cy = 0; pts.forEach((p) => { cx += p[0]; cy += p[1]; }); cx /= pts.length; cy /= pts.length;
  let d = 0; pts.forEach((p) => { d += Math.hypot(p[0] - cx, p[1] - cy); }); d /= pts.length;
  const s = d > 1e-12 ? Math.SQRT2 / d : 1;
  return { T: [s, 0, -s * cx, 0, s, -s * cy, 0, 0, 1], pts: pts.map((p) => [(p[0] - cx) * s, (p[1] - cy) * s] as Pt) };
}

/** Simetrik matrisin özdeğer/özvektörleri (Jacobi döndürmeleri). Özdeğerler artan sırada döner. */
export function jacobiEigen(M: number[][]): { values: number[]; vectors: number[][] } {
  const n = M.length, a = M.map((r) => r.slice()), V = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j): number => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 80; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j];
    if (off < 1e-26) break;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      const apq = a[p][q]; if (Math.abs(apq) < 1e-300) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * apq), t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
      for (let k = 0; k < n; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < n; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
    }
  }
  const idx = Array.from({ length: n }, (_, i) => i).sort((i, j) => a[i][i] - a[j][j]);
  return { values: idx.map((i) => a[i][i]), vectors: idx.map((i) => V.map((r) => r[i])) };
}

/** src → dst homografisi (normalize edilmiş DLT). En az 4 nokta; noktalar tek doğru üzerindeyse ya da üçten fazlası doğrusalsa null. */
export function fitHomography(src: Pt[], dst: Pt[]): Mat3 | null {
  const n = src.length; if (n < 4 || dst.length !== n) return null;
  const ns = normalization(src), nd = normalization(dst), M = Array.from({ length: 9 }, () => new Array<number>(9).fill(0));
  for (let k = 0; k < n; k++) {
    const [x, y] = ns.pts[k], [u, v] = nd.pts[k];
    const r1 = [-x, -y, -1, 0, 0, 0, u * x, u * y, u], r2 = [0, 0, 0, -x, -y, -1, v * x, v * y, v];
    for (const r of [r1, r2]) for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) M[i][j] += r[i] * r[j];
  }
  const { values, vectors } = jacobiEigen(M);
  if (values[1] < 1e-9 * Math.max(values[8], 1e-30)) return null;        // boş uzay tek boyutlu değil: dejenere (ör. doğrusal) konfigürasyon
  const hn = vectors[0], Tdi = invert3(nd.T); if (!Tdi) return null;
  const H = mul3(mul3(Tdi, hn), ns.T);
  if (H.some((v) => !isFinite(v))) return null;
  const Hn = normalizeH(H);
  return Hn;
}

/** Her nokta için H(src) ile dst arasındaki uzaklık (dst birimi). Dönüşemeyen noktada Infinity. */
export function reprojErrors(H: Mat3, src: Pt[], dst: Pt[]): number[] {
  return src.map((p, i) => { const q = applyH(H, p); return q ? Math.hypot(q[0] - dst[i][0], q[1] - dst[i][1]) : Infinity; });
}
export const rms = (e: number[]) => (e.length ? Math.sqrt(e.reduce((s, v) => s + v * v, 0) / e.length) : 0);

/** İki homografi arasında t∈[0,1] ara değeri. Köşe noktalarının görüntüleri doğrusal karıştırılıp 4 noktadan yeniden çözülür (parametreleri doğrudan karıştırmaktan daha kararlı: sonuç hep geçerli bir homografi); köşeler kameranın arkasındaysa matris elemanları doğrusal karıştırılır. */
export function lerpHomography(Ha: Mat3, Hb: Mat3, t: number, anchors: Pt[]): Mat3 {
  if (t <= 0) return Ha; if (t >= 1) return Hb;
  const ia: Pt[] = [], ib: Pt[] = []; let ok = true;
  for (const p of anchors) { const a = applyH(Ha, p), b = applyH(Hb, p); if (!a || !b || wOf(Ha, p) * wOf(Hb, p) <= 0) { ok = false; break; } ia.push(a); ib.push(b); }
  if (ok) {
    const mid = ia.map((a, i) => [a[0] + (ib[i][0] - a[0]) * t, a[1] + (ib[i][1] - a[1]) * t] as Pt), H = fitHomography(anchors, mid);
    if (H) return H;
  }
  const A = normalizeH(Ha), B = normalizeH(Hb); return A.map((v, i) => v + (B[i] - v) * t);
}
