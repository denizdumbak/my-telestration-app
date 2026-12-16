import { describe, expect, it } from "vitest";
import { stopProgress } from "./stop-progress";
import type { Obj } from "../core/types";

const vision = { id: 3, type: "shape", kind: "vision" } as Obj;
const ring = { id: 1, type: "ring" } as Obj;
const label = { id: 2, type: "label" } as Obj;
const area = { id: 4, type: "area" } as Obj;

describe("durak animasyon ilerlemesi", () => {
  it("giriş sırası: alan, halka, görüş, etiket; hepsi başlar ve oturur (görüş dahil)", () => {
    const s = { objects: [label, vision, ring, area], anim: true, hold: 5 };
    const early = stopProgress(s, 0.2).prog;          // henüz hiçbiri başlamadı
    expect([...early.values()].every((p) => p <= 0)).toBe(true);
    const mid = stopProgress(s, 1.2).prog;
    expect(mid.get(4)!).toBeGreaterThan(mid.get(1)!);       // alan önce
    expect(mid.get(1)!).toBeGreaterThan(mid.get(3)!);       // halka görüşten önce
    expect(mid.get(3)!).toBeGreaterThan(mid.get(2)!);       // görüş etiketten önce
    const late = stopProgress(s, 4).prog;
    [1, 2, 3, 4].forEach((id) => expect(late.get(id)!).toBeGreaterThanOrEqual(1));   // görüş koni dahil yerleşir
  });
  it("animasyon kapalıyken her öğe başlangıçtan itibaren yerleşmiş", () => {
    const { prog } = stopProgress({ objects: [ring, vision], anim: false, hold: 5 }, 0);
    expect(prog.get(3)).toBeGreaterThanOrEqual(1);
  });
  it("süre dolarken saydamlık sönümlenir", () => {
    const s = { objects: [ring], anim: true, hold: 5 };
    expect(stopProgress(s, 2).alpha).toBe(1);
    expect(stopProgress(s, 4.9).alpha).toBeLessThan(0.5);
    expect(stopProgress(s, 5).alpha).toBe(0);
  });
});
