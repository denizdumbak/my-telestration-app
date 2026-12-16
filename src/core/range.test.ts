import { describe, expect, it } from "vitest";
import { ENTRY, EXIT, inRange, isRange, rangeProgress, visibleRange } from "./range";
import { objInterval } from "./intervals";
import type { Obj } from "./types";

const r = (id: number, t0: number, t1: number, extra: Partial<Obj> = {}): Obj => ({ id, type: "ring", x: 0, y: 0, t0, t1, ...extra });
describe("aralık çizimleri", () => {
  it("durak çizimi (t0 yok) her zaman görünür sayılır, aralık çizimi yalnızca aralıkta", () => {
    expect(isRange({ id: 1, type: "ring" })).toBe(false); expect(inRange({ id: 1, type: "ring" }, 99)).toBe(true);
    const o = r(1, 2, 5); expect(inRange(o, 1.99)).toBe(false); expect(inRange(o, 2)).toBe(true); expect(inRange(o, 5)).toBe(true); expect(inRange(o, 5.01)).toBe(false);
  });
  it("objInterval çizimin kendi t0/t1 değerini kullanır", () => { expect(objInterval(r(1, 2, 5), null, 10)).toEqual([2, 5]); });
  it("giriş 0→1, yerleşmiş >1, çıkış 1→0 (ters motion)", () => {
    const o = r(1, 10, 20);
    expect(rangeProgress(o, 10, true)).toBe(0); expect(rangeProgress(o, 10 + ENTRY / 2, true)).toBeCloseTo(0.5);
    expect(rangeProgress(o, 10 + ENTRY, true)).toBeCloseTo(1); expect(rangeProgress(o, 15, true)).toBeGreaterThan(1);
    expect(rangeProgress(o, 20 - EXIT + 1e-6, true)).toBeCloseTo(1); expect(rangeProgress(o, 20 - EXIT / 2, true)).toBeCloseTo(0.5); expect(rangeProgress(o, 20, true)).toBe(0);
  });
  it("kısa aralıkta giriş ve çıkış sıkışır, animasyon kapalıysa sert kesim, düzenlemede (animate=false) sabit 1", () => {
    const o = r(1, 0, 1); expect(rangeProgress(o, 0.25, true)).toBeCloseTo(0.5); expect(rangeProgress(o, 0.99, true)).toBeLessThan(0.1);
    const n = r(2, 0, 4, { anim: false }); expect(rangeProgress(n, 0, true)).toBeGreaterThanOrEqual(1); expect(rangeProgress(n, 3.99, true)).toBeGreaterThanOrEqual(1);
    expect(rangeProgress(o, 0.1, false)).toBe(1);
    expect(rangeProgress(r(3, 0, 10), 9.9, true, true)).toBeGreaterThan(1);   // dondurulmuş karede çıkış hesaplanmaz
  });
  it("halkası görünmeyen bağlantı ve etiket gizlenir", () => {
    const a = r(1, 0, 2), b = r(2, 0, 5), link = { id: 3, type: "link", from: 1, to: 2, t0: 0, t1: 5 } as Obj, lab = { id: 4, type: "label", anchor: 1, t0: 0, t1: 5 } as Obj;
    expect(visibleRange([a, b, link, lab], 1).map((o) => o.id)).toEqual([1, 2, 3, 4]);
    expect(visibleRange([a, b, link, lab], 3).map((o) => o.id)).toEqual([2]);
  });
});
