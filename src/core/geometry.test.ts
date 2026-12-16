import { describe, expect, it, beforeEach } from "vitest";
import { arrowCtrl, arrowPts, centroid, dist, inside, polyDist, qpt, ringR, segDist, visionGeom } from "./geometry";
import { setUnitFromWidth } from "./units";
import type { Obj } from "./types";

beforeEach(() => setUnitFromWidth(1000)); // birim = 1

describe("geometri", () => {
  it("mesafe ve doğru parçası mesafesi", () => {
    expect(dist([0, 0], [3, 4])).toBe(5);
    expect(segDist([5, 5], [0, 0], [10, 0])).toBe(5);
    expect(segDist([-3, 4], [0, 0], [10, 0])).toBe(5);   // uç noktaya en yakın
  });
  it("çokgen içinde nokta ve ağırlık merkezi", () => {
    const sq: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    expect(inside(sq, 5, 5)).toBe(true);
    expect(inside(sq, 15, 5)).toBe(false);
    expect(centroid(sq)).toEqual([5, 5]);
    expect(polyDist([5, 12], [...sq, sq[0]])).toBe(2);
  });
  it("kavisli ok: kontrol noktası ve eğri uçları", () => {
    const o = { id: 1, type: "arrow", a: [0, 0], b: [10, 0], c: [5, 8], curved: true } as Obj;
    expect(arrowCtrl(o)).toEqual([5, 8]);
    const pts = arrowPts(o, 10);
    expect(pts[0]).toEqual([0, 0]); expect(pts[10]).toEqual([10, 0]);
    expect(qpt([0, 0], [5, 8], [10, 0], 0.5)[1]).toBe(4);
    expect(arrowCtrl({ ...o, curved: false } as Obj)).toEqual([5, 0]);
  });
  it("halka yarıçapı birimle ölçeklenir", () => {
    setUnitFromWidth(2000);
    expect(ringR({ id: 1, type: "ring", size: 20 } as Obj)).toEqual([40, 40 * 0.34]);
  });
  it("görüş hüzmesi: koni dar başlar, silindir sabit genişlik", () => {
    const base = { id: 1, type: "shape", kind: "vision", p1: [0, 0], p2: [100, 0], bw: 40 };
    const koni = visionGeom({ ...base, form: "koni" } as Obj), sil = visionGeom({ ...base, form: "silindir" } as Obj);
    expect(koni.L).toBe(100);
    expect(koni.w1).toBe(20); expect(koni.w0).toBeCloseTo(2.4);
    expect(sil.w0).toBe(20);
    expect(koni.poly.length).toBeGreaterThan(30);
    expect(koni.poly.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
  });
});
