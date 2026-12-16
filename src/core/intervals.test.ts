import { describe, expect, it } from "vitest";
import { objInterval, rulerStep, sliderFromZoom, zoomFromSlider } from "./intervals";
import type { Stop } from "./types";

const stop = { id: 1, t: 2, hold: 5 } as unknown as Stop;
describe("objInterval", () => {
  it("duraktaki çizim: durak anından donma süresi kadar, video süresiyle sınırlı", () => {
    expect(objInterval({ id: 1, type: "ring" }, stop, 10)).toEqual([2, 7]);
    expect(objInterval({ id: 1, type: "ring" }, stop, 4)).toEqual([2, 4]);
  });
  it("görüntü modunda tüm süre; kendi t0/t1'i varsa o", () => {
    expect(objInterval({ id: 1, type: "ring" }, null, 1)).toEqual([0, 1]);
    expect(objInterval({ id: 1, type: "ring", t0: 3, t1: 6 }, stop, 10)).toEqual([3, 6]);
    expect(objInterval({ id: 1, type: "ring", t0: 3 }, stop, 10)).toEqual([3, 10]);
  });
});
describe("cetvel ve yakınlaştırma", () => {
  it("yakınlaştıkça daha sık adım seçilir", () => {
    expect(rulerStep(60, 700)).toBeGreaterThan(rulerStep(60, 7000));
    expect(rulerStep(4, 1400)).toBe(0.2);
  });
  it("sürgü dönüşümü tersinirdir", () => {
    expect(zoomFromSlider(0, 60)).toBe(1); expect(zoomFromSlider(100, 60)).toBeCloseTo(60);
    expect(sliderFromZoom(zoomFromSlider(40, 60), 60)).toBe(40);
  });
});
