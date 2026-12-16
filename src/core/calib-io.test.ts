import { describe, expect, it } from "vitest";
import { S } from "./state";
import { applyH } from "./homography";
import { templatePoints } from "./pitch";
import { clearCalib, commitKey, loadCalib, serializeCalib, calAt, resizePitch, toPitch, toImage } from "./calib";

const ids = ["l:pf-u", "l:pf-d", "l:sf-u", "l:sf-d", "m:u", "m:d"];
function ptsFor(t: number) {
  const tp = templatePoints(105, 68).filter((p) => ids.includes(p.id));
  return tp.map((p) => { const s = 1 + t * 0.1; return { id: p.id, pit: p.pit, img: [300 + p.pit[0] * 12 * s + p.pit[1] * 2, 200 + p.pit[1] * 9 * s + p.pit[0] * 1.5] as [number, number] }; });
}
describe("kalibrasyon kayıt/yükleme", () => {
  it("serileştir -> yükle -> aynı homografi", () => {
    clearCalib();
    commitKey(0, ptsFor(0));
    const a = calAt(0)!;
    const json = JSON.parse(JSON.stringify(serializeCalib()));
    clearCalib(); expect(calAt(0)).toBeNull();
    loadCalib(json);
    const b = calAt(0)!;
    expect(b).not.toBeNull();
    const p = applyH(a.H, [10, 20])!, q = applyH(b.H, [10, 20])!;
    expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeLessThan(1e-6);
  });
  it("iki anahtar arasında enterpolasyon: uçlar korunur, orta ikisinin arasında", () => {
    clearCalib();
    commitKey(0, ptsFor(0)); commitKey(2, ptsFor(2));
    const x0 = toImage([50, 30], calAt(0))![0], x2 = toImage([50, 30], calAt(2))![0], x1 = toImage([50, 30], calAt(1))![0];
    expect(Math.min(x0, x2)).toBeLessThanOrEqual(x1); expect(x1).toBeLessThanOrEqual(Math.max(x0, x2));
    const back = toPitch(toImage([50, 30], calAt(1))!, calAt(1))!;
    expect(Math.hypot(back[0] - 50, back[1] - 30)).toBeLessThan(1e-6);
  });
  it("eski (kalibrasyonsuz) proje yüklenirse kalibrasyon yok", () => {
    clearCalib(); loadCalib(undefined);
    expect(S.calib).toBeNull();
  });
  it("saha boyutu değişince şablon noktaları ölçeklenir ve çözüm sürer", () => {
    clearCalib(); commitKey(0, ptsFor(0));
    resizePitch(100, 64);
    expect(S.calib!.L).toBe(100); expect(S.calib!.W).toBe(64);
  });
});
