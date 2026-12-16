import { describe, expect, it } from "vitest";
import { col, rgba } from "./color";
import { S } from "./state";

describe("renk", () => {
  it("takım renkleri tek yerden çözülür", () => {
    S.teams = { A: "#112233", B: "#abcdef" };
    expect(col("@A")).toBe("#112233"); expect(col("@B")).toBe("#abcdef"); expect(col("#fff")).toBe("#fff");
    expect(rgba("@A", 0.5)).toBe("rgba(17,34,51,0.5)");
    expect(rgba("#fff", 1)).toBe("rgba(255,255,255,1)");
    S.teams = { A: "#FFD400", B: "#E53935" };
  });
});
