import { S } from "./state";

/** "@A" / "@B" takım rengine çözülür. */
export const col = (c: string): string => (c === "@A" ? S.teams.A : c === "@B" ? S.teams.B : c);
export const rgba = (hex: string, a: number): string => {
  const h = col(hex).replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
