import { describe, expect, it } from "vitest";
import { boxBlur } from "./blur";

describe("kutu bulanıklığı", () => {
  it("sabit alanı korur, tek pikseli yayar ve toplamı korur", () => {
    const W = 9, H = 9, flat = new Float32Array(W * H).fill(1);
    expect(boxBlur(flat, W, H, 1).every((v) => Math.abs(v - 1) < 1e-6)).toBe(true);
    const dot = new Float32Array(W * H); dot[4 * W + 4] = 1;
    const out = boxBlur(dot, W, H, 1);
    expect(out[4 * W + 4]).toBeCloseTo(1 / 9);
    expect(out.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });
});
