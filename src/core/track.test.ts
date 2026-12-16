import { describe, expect, it } from "vitest";
import { applyKeyframes, interpolate, KF_EPS, moveKey, readVals, removeKey, shiftKeys, upsertKey, type Kf } from "./track";
import type { Obj } from "./types";

const K = (t: number, ...v: number[]): Kf => ({ t, v });
describe("anahtar kare enterpolasyonu", () => {
  it("iki anahtarda doğrusal ve yumuşak aynı ara değeri verir", () => {
    const ks = [K(1, 100, 200), K(3, 300, 400)];
    expect(interpolate(ks, 2, "linear")).toEqual([200, 300]);
    const s = interpolate(ks, 2, "smooth"); expect(s[0]).toBeCloseTo(200, 6); expect(s[1]).toBeCloseTo(300, 6);
  });
  it("uçlarda ilk/son değeri korur, tek anahtarda sabittir", () => {
    const ks = [K(1, 10, 10), K(2, 20, 30)];
    expect(interpolate(ks, 0, "smooth")).toEqual([10, 10]); expect(interpolate(ks, 9, "smooth")).toEqual([20, 30]);
    expect(interpolate([K(5, 7, 8)], 1)).toEqual([7, 8]);
  });
  it("anahtar zamanında tam değeri verir (Catmull-Rom anahtarlardan geçer)", () => {
    const ks = [K(0, 0, 0), K(1, 100, 50), K(2, 100, 200), K(4, 400, 0)];
    ks.forEach((k) => { const v = interpolate(ks, k.t, "smooth"); expect(v[0]).toBeCloseTo(k.v[0], 6); expect(v[1]).toBeCloseTo(k.v[1], 6); });
  });
  it("Catmull-Rom üç anahtarda doğrusaldan farklı, yumuşak bir eğri çizer; doğrusal ise bölme noktasında kırılır", () => {
    const ks = [K(0, 0, 0), K(1, 100, 0), K(2, 100, 100)];
    const s = interpolate(ks, 0.5, "smooth"), l = interpolate(ks, 0.5, "linear");
    expect(l).toEqual([50, 0]);
    expect(Math.abs(s[1] - l[1]) + Math.abs(s[0] - l[0])).toBeGreaterThan(0.5);
  });
  it("monoton hareketi tersine çevirmez (eşit aralıklı, doğrusal hareket)", () => {
    const ks = [K(0, 0, 0), K(1, 50, 0), K(2, 100, 0), K(3, 150, 0)];
    for (let t = 0; t <= 3; t += 0.1) expect(interpolate(ks, t, "smooth")[0]).toBeCloseTo((t * 150) / 3, 5);
  });
});
describe("anahtar kare işlemleri", () => {
  const ring = (): Obj => ({ id: 1, type: "ring", x: 10, y: 20, t0: 1, t1: 4 });
  it("upsert sıralı ekler, aynı karede günceller", () => {
    const o = ring(); upsertKey(o, 3, [5, 5]); upsertKey(o, 1, [1, 1]); upsertKey(o, 3 + KF_EPS / 2, [9, 9]);
    expect(o.kf.map((k: Kf) => k.t)).toEqual([1, 3]); expect(o.kf[1].v).toEqual([9, 9]);
  });
  it("applyKeyframes canlı konumu zamana göre yazar; vision için p1 ve p2", () => {
    const o = ring(); upsertKey(o, 1, [0, 0]); upsertKey(o, 3, [200, 100]); applyKeyframes([o], 2);
    expect([o.x, o.y]).toEqual([100, 50]);
    const v: Obj = { id: 2, type: "shape", kind: "vision", p1: [0, 0], p2: [10, 0], t0: 0, t1: 5 };
    upsertKey(v, 0, readVals(v)); upsertKey(v, 2, [100, 0, 110, 0]); applyKeyframes([v], 1);
    expect(v.p1).toEqual([50, 0]); expect(v.p2).toEqual([60, 0]);
  });
  it("anahtarsız nesneye dokunmaz; moveKey/removeKey/shiftKeys", () => {
    const o = ring(); applyKeyframes([o], 2); expect([o.x, o.y]).toEqual([10, 20]);
    const a = upsertKey(o, 1, [0, 0]), b = upsertKey(o, 3, [9, 9]);
    moveKey(o, b, 2, 0, 5); expect(b.t).toBe(2);
    moveKey(o, b, 1, 0, 5); expect(Math.abs(b.t - a.t)).toBeGreaterThanOrEqual(KF_EPS - 1e-9);
    shiftKeys(o, 0.5); expect(a.t).toBeCloseTo(1.5);
    removeKey(o, a); removeKey(o, b); expect(o.kf).toBeUndefined();
  });
});
