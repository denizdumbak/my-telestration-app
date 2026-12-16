import { describe, expect, it } from "vitest";
import { applyH, fitHomography, invert3, lerpHomography, mul3, reprojErrors, rms, type Mat3, type Pt } from "./homography";
import { solveKey, viewAt, newCalib, type CalPt } from "./calib";
import { templatePoints, pitchLines, polyArea } from "./pitch";

// Sentetik kamera: 105x68 saha düzleminden 1920x1080 görüntüye bilinen perspektif projeksiyon (yan tribün, yüksekten bakış).
function camera(yaw: number, tilt: number, f: number, cx: number, cy: number, pos: [number, number, number]): Mat3 {
  // dünya: X (uzunluk), Y (genişlik), Z yukarı; kamera pos'ta, yaw (Z çevresinde) ve tilt (aşağı bakış) ile. Saha düzlemi Z=0 → H = K [r1 r2 t]
  const cyw = Math.cos(yaw), syw = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
  // kamera ekseni: ileri = (cosyaw cos tilt, sinyaw cos tilt, -sin tilt)
  const fwd = [cyw * ct, syw * ct, -st], right = [syw, -cyw, 0], up = [fwd[1] * right[2] - fwd[2] * right[1], fwd[2] * right[0] - fwd[0] * right[2], fwd[0] * right[1] - fwd[1] * right[0]];
  // görüntü y aşağı: down = -(up')... kamera koordinatı: x=right, y=down, z=fwd
  const down = [-(-st * 0 + 0), 0, 0]; void down;
  const dwn = [fwd[1] * right[2] - fwd[2] * right[1], fwd[2] * right[0] - fwd[0] * right[2], fwd[0] * right[1] - fwd[1] * right[0]]; void up;
  const R = [right, dwn, fwd]; // satırlar
  const t = R.map((r) => -(r[0] * pos[0] + r[1] * pos[1] + r[2] * pos[2]));
  const K = [f, 0, cx, 0, f, cy, 0, 0, 1];
  const M = [R[0][0], R[0][1], t[0], R[1][0], R[1][1], t[1], R[2][0], R[2][1], t[2]];
  const H = mul3(K, M); return H.map((v) => v / H[8]);
}
const rand = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());

const Htrue = camera(Math.PI / 2 + 0.05, 0.42, 1800, 960, 540, [52.5, -38, 28]);   // yan tribünden orta sahaya bakar
const project = (P: Pt) => applyH(Htrue, P)!;

describe("homografi", () => {
  it("bilinen projeksiyon geçerli: saha görüntüde kalıyor", () => {
    const c = project([52.5, 34]);
    expect(c[0]).toBeGreaterThan(0); expect(c[0]).toBeLessThan(1920); expect(c[1]).toBeGreaterThan(0); expect(c[1]).toBeLessThan(1080);
  });
  it("hatasız noktalarla yeniden projeksiyon hatası 1 px'in altında", () => {
    const tp = templatePoints(105, 68).filter((p) => ["l:pf-u", "l:pf-d", "l:sf-u", "l:sf-d", "m:u", "m:d", "m:c"].includes(p.id));
    const H = fitHomography(tp.map((p) => p.pit), tp.map((p) => project(p.pit)))!;
    expect(H).not.toBeNull();
    const err = reprojErrors(H, tp.map((p) => p.pit), tp.map((p) => project(p.pit)));
    expect(Math.max(...err)).toBeLessThan(1e-6);
    // ayrıca kalibrasyonda kullanılmamış noktalar da doğru projekte edilir
    const test = templatePoints(105, 68).filter((p) => !tp.some((q) => q.id === p.id));
    const e2 = test.map((p) => { const a = applyH(H, p.pit)!, b = project(p.pit); return Math.hypot(a[0] - b[0], a[1] - b[1]); });
    expect(Math.max(...e2)).toBeLessThan(1e-3);
  });
  it("0,4 px gürültülü tıklamalarda: yeniden projeksiyon hatası < 1 px, ölçülen mesafe hatası < %2", () => {
    const r = rand(7), ids = ["l:pf-u", "l:pf-d", "l:sf-u", "l:sf-d", "l:spot", "m:c", "m:u", "m:d"];
    const tp = templatePoints(105, 68).filter((p) => ids.includes(p.id));
    const imgs = tp.map((p) => { const q = project(p.pit); return [q[0] + gauss(r) * 0.4, q[1] + gauss(r) * 0.4] as Pt; });
    const pts: CalPt[] = tp.map((p, i) => ({ id: p.id, img: imgs[i], pit: p.pit }));
    const key = solveKey(pts, 0)!;
    expect(key).not.toBeNull();
    expect(key.rmse).toBeLessThan(1);
    // ölçüm: ceza sahası genişliği (40,32 m), alan genişliği, orta daire çapı ve saha uzunluğu
    const view = viewAt({ ...newCalib(), keys: [key] }, 0)!;
    const measure = (a: Pt, b: Pt) => { const A = applyH(view.Hi, project(a))!, B = applyH(view.Hi, project(b))!; return Math.hypot(A[0] - B[0], A[1] - B[1]); };
    const cases: [Pt, Pt, number][] = [[[16.5, 13.84], [16.5, 54.16], 40.32], [[0, 24.84], [0, 43.16], 18.32], [[52.5 - 9.15, 34], [52.5 + 9.15, 34], 18.3], [[0, 34], [105, 34], 105], [[10, 5], [80, 60], Math.hypot(70, 55)]];
    for (const [a, b, truth] of cases) expect(Math.abs(measure(a, b) - truth) / truth).toBeLessThan(0.02);
  });
  it("105x68 sahada 4 nokta (kale alanı + ceza sahası ön köşeleri) çözülür, kalan şablon noktaları 1 px içinde", () => {
    const ids = ["l:pf-u", "l:pf-d", "l:sf-u", "l:sf-d"], tp = templatePoints(105, 68);
    const sel = tp.filter((p) => ids.includes(p.id)), pts: CalPt[] = sel.map((p) => ({ id: p.id, img: project(p.pit), pit: p.pit }));
    const key = solveKey(pts, 0)!; expect(key.rmse).toBeLessThan(1e-6);
    tp.forEach((p) => { const a = applyH(key.H, p.pit)!, b = project(p.pit); expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(1); });
  });
  it("tek doğru üzerindeki noktalarda çözüm reddedilir", () => {
    const pts: CalPt[] = [0, 10, 20, 30, 40].map((x, i) => ({ id: "x" + i, img: [100 + x * 3, 200 + x], pit: [x, 5] }));
    expect(solveKey(pts, 0)).toBeNull();
    expect(fitHomography(pts.map((p) => p.pit), pts.map((p) => p.img))).toBeNull();
  });
  it("3 noktada çözüm yok", () => { expect(solveKey([0, 1, 2].map((i) => ({ id: "a" + i, img: [i * 10, i * i] as Pt, pit: [i, i * 2] as Pt })), 0)).toBeNull(); });
  it("ters matris ve çift yönlü dönüşüm tutarlı", () => {
    const Hi = invert3(Htrue)!, p: Pt = [30, 20], q = applyH(Hi, applyH(Htrue, p)!)!;
    expect(Math.hypot(q[0] - p[0], q[1] - p[1])).toBeLessThan(1e-6);
  });
  it("ara kare: iki anahtar arasında ara değer her iki ucu da tutar ve ortada makul", () => {
    const Hb = camera(Math.PI / 2 + 0.15, 0.40, 1900, 960, 540, [60, -38, 28]), anchors: Pt[] = [[0, 0], [105, 0], [105, 68], [0, 68]];
    const mk = (H: Mat3, t: number) => solveKey(templatePoints(105, 68).filter((p) => ["l:pf-u", "l:pf-d", "m:u", "m:d", "m:c"].includes(p.id)).map((p) => ({ id: p.id, img: applyH(H, p.pit)!, pit: p.pit })), t)!;
    const ka = mk(Htrue, 0), kb = mk(Hb, 2), c = { ...newCalib(), keys: [ka, kb] };
    const at0 = viewAt(c, 0)!, at2 = viewAt(c, 2)!, mid = viewAt(c, 1)!;
    expect(applyH(at0.H, [52.5, 34])![0]).toBeCloseTo(applyH(ka.H, [52.5, 34])![0], 3);
    expect(applyH(at2.H, [52.5, 34])![1]).toBeCloseTo(applyH(kb.H, [52.5, 34])![1], 3);
    const m = applyH(mid.H, [52.5, 34])!, a = applyH(ka.H, [52.5, 34])!, b = applyH(kb.H, [52.5, 34])!;
    expect(m[0]).toBeGreaterThan(Math.min(a[0], b[0]) - 1); expect(m[0]).toBeLessThan(Math.max(a[0], b[0]) + 1);
    expect(lerpHomography(ka.H, kb.H, 0.5, anchors)).toHaveLength(9);
    // ara kare homografisi gerçek ara kamerayla (yaw/konum ortası) birkaç piksel içinde
    const Hm = camera(Math.PI / 2 + 0.10, 0.41, 1850, 960, 540, [56, -38, 28]), g = applyH(Hm, [52.5, 34])!;
    expect(Math.hypot(m[0] - g[0], m[1] - g[1])).toBeLessThan(25);
  });
  it("şablon: FIFA ölçüleri doğru (ceza sahası 40,32 × 16,5; kale alanı 18,32 × 5,5)", () => {
    const tp = new Map(templatePoints(105, 68).map((p) => [p.id, p.pit]));
    const w = (a: string, b: string) => Math.hypot(tp.get(a)![0] - tp.get(b)![0], tp.get(a)![1] - tp.get(b)![1]);
    expect(w("l:pf-u", "l:pf-d")).toBeCloseTo(40.32, 6); expect(w("l:pf-u", "l:pg-u")).toBeCloseTo(16.5, 6);
    expect(w("l:sf-u", "l:sf-d")).toBeCloseTo(18.32, 6); expect(w("r:sf-u", "r:sg-u")).toBeCloseTo(5.5, 6);
    expect(tp.get("r:spot")![0]).toBeCloseTo(105 - 11, 6);
    expect(pitchLines(105, 68).length).toBeGreaterThan(10);
    expect(rms([3, 4])).toBeCloseTo(Math.sqrt(12.5), 9);
  });
  it("çokgen alanı: ceza sahası 16,5 × 40,32 = 665,28 m²", () => {
    expect(polyArea([[0, 13.84], [16.5, 13.84], [16.5, 54.16], [0, 54.16]])).toBeCloseTo(665.28, 6);
  });
});
