import { describe, expect, it } from "vitest";
import { parseProject, serializeImageProject, serializeVideoProject } from "../export/project-format";

describe("proje dosyası biçimi", () => {
  const teams = { A: "#fff", B: "#000" };
  it("görüntü projesi gidiş-dönüş", () => {
    const txt = serializeImageProject({ W: 1600, H: 900, image: null, teams, objects: [{ id: 1, type: "ring", x: 1, y: 2 }], seq: 2, sens: 50 });
    const d = parseProject(txt);
    expect(d.app).toBe("taktik-alan-cizici"); expect(d.v).toBe(2);
    expect((d as { objects: unknown[] }).objects).toHaveLength(1);
  });
  it("video projesi duraklarla gidiş-dönüş", () => {
    const txt = serializeVideoProject({ videoName: "a.mp4", W: 1280, H: 720, teams, seq: 5, sens: 60, stops: [{ t: 2, hold: 5, anim: true, objects: [] }] });
    const d = parseProject(txt);
    expect(d.mode).toBe("video"); expect((d as { stops: unknown[] }).stops).toHaveLength(1);
  });
  it("başka dosyayı reddeder", () => {
    expect(() => parseProject('{"foo":1}')).toThrow();
    expect(() => parseProject("bozuk")).toThrow();
  });
});
