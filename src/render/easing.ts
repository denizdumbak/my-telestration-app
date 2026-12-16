export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const easeOut = (p: number) => 1 - Math.pow(1 - clamp01(p), 3);
export const easeInOut = (p: number) => { p = clamp01(p); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; };
export const phase = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));
