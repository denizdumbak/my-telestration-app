import { describe, expect, it } from "vitest";
import { easeInOut, easeOut, phase } from "./easing";

describe("yumuşatma", () => {
  it("uçlar sabit, ortası monoton", () => {
    expect(easeOut(0)).toBe(0); expect(easeOut(1)).toBe(1);
    expect(easeInOut(0)).toBe(0); expect(easeInOut(1)).toBe(1); expect(easeInOut(0.5)).toBeCloseTo(0.5);
    expect(easeOut(0.3)).toBeLessThan(easeOut(0.6));
    expect(phase(0.5, 0.25, 0.75)).toBeCloseTo(0.5); expect(phase(2, 0, 1)).toBe(1); expect(phase(-1, 0, 1)).toBe(0);
  });
});
