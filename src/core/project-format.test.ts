import type { Obj } from "./types";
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

import { migrateProject, SCHEMA_VERSION } from "../export/project-format";
describe("proje şeması sürümü (v2.2)", () => {
  const teams = { A: "#fff", B: "#000" };
  it("yeni dosyalar schemaVersion taşır; aralık çizimleri ve anahtar kareler gidiş-dönüş yapar", () => {
    const range: Obj[] = [{ id: 7, type: "ring", x: 1, y: 2, t0: 1, t1: 3, kf: [{ t: 1, v: [1, 2] }, { t: 2, v: [5, 6] }] }];
    const d = parseProject(serializeVideoProject({ videoName: "a.mp4", W: 640, H: 360, teams, seq: 8, sens: 50, stops: [], range }));
    expect((d as { schemaVersion: number }).schemaVersion).toBe(SCHEMA_VERSION);
    expect((d as { range: unknown[] }).range).toEqual(range);
    expect((parseProject(serializeImageProject({ W: 1, H: 1, image: null, teams, objects: [], seq: 1, sens: 50 })) as { schemaVersion: number }).schemaVersion).toBe(SCHEMA_VERSION);
  });
  it("eski (v2.0/v2.1) video ve görüntü dosyaları açılır: aralık listesi boş, şema yükseltilir", () => {
    const oldVideo = JSON.stringify({ app: "taktik-alan-cizici", v: 3, mode: "video", videoName: "x.mp4", W: 640, H: 360, teams, seq: 3, sens: 50, stops: [{ t: 1, hold: 5, anim: true, objects: [{ id: 1, type: "ring", x: 1, y: 1 }] }] });
    const v = parseProject(oldVideo) as unknown as { range: unknown[]; stops: unknown[]; schemaVersion: number };
    expect(v.range).toEqual([]); expect(v.stops).toHaveLength(1); expect(v.schemaVersion).toBe(SCHEMA_VERSION);
    const oldImage = JSON.stringify({ app: "taktik-alan-cizici", v: 2, W: 10, H: 10, image: null, teams, seq: 2, sens: 50 });
    expect((parseProject(oldImage) as unknown as { objects: unknown[] }).objects).toEqual([]);
  });
  it("daha yeni şemadan gelen dosyayı reddeder", () => {
    expect(() => migrateProject({ app: "taktik-alan-cizici", schemaVersion: SCHEMA_VERSION + 1 })).toThrow("newer-version");
  });
});

import { newCodeState, press } from "../code/model";
describe("proje şeması v7 (v2.6, klipler)", () => {
  it("v6 projesi (clips yok) açılır; v7 klipler gidiş-dönüş yapar; daha yeni şema reddedilir", () => {
    const v6 = JSON.stringify({ app: "taktik-alan-cizici", v: 3, schemaVersion: 6, mode: "video", videoName: "x.mp4", W: 640, H: 360, teams: { A: "#fff", B: "#000" }, seq: 3, sens: 50, range: [], stops: [] });
    const d = parseProject(v6) as unknown as { clips?: unknown; schemaVersion: number };
    expect(d.schemaVersion).toBe(7); expect(d.clips).toBeUndefined();
    const clips = { lists: [{ id: 1, name: "L", clips: [{ id: 2, name: "k", note: "", t0: 1, t1: 4, evId: null, draw: true }], trans: "fade" as const, transSec: 0.5, cards: true, cardSec: 2 }], active: 1, seq: 3 };
    const r = parseProject(serializeVideoProject({ videoName: "a.mp4", W: 640, H: 360, teams: { A: "#fff", B: "#000" }, seq: 2, sens: 50, stops: [], clips })) as unknown as { clips: typeof clips };
    expect(r.clips).toEqual(clips);
    expect(() => parseProject(JSON.stringify({ app: "taktik-alan-cizici", v: 3, schemaVersion: 8, mode: "video" }))).toThrow("newer-version");
  });
});

describe("proje şeması v6 (v2.5, kodlama)", () => {
  const teams = { A: "#fff", B: "#000" };
  it("kod durumu (şablon, kadro, olaylar) gidiş-dönüş yapar", () => {
    const code = newCodeState(); code.roster.push({ id: "A9", team: "A", no: 9, name: "Ali", pos: "ST" });
    press(code, code.buttons[3], 12, 100, { tags: ["Başarılı"], players: ["A9"] });
    const d = parseProject(serializeVideoProject({ videoName: "a.mp4", W: 640, H: 360, teams, seq: 2, sens: 50, stops: [], code })) as unknown as { code: typeof code; schemaVersion: number };
    expect(d.schemaVersion).toBe(7); expect(d.code).toEqual(code);
  });
  it("v5 projesi (kodlama alanı yok) açılır ve v6'ya yükseltilir", () => {
    const v5 = JSON.stringify({ app: "taktik-alan-cizici", v: 3, schemaVersion: 5, mode: "video", videoName: "x.mp4", W: 640, H: 360, teams, seq: 3, sens: 50, range: [], stops: [], calib: null });
    const d = parseProject(v5) as unknown as { code?: unknown; schemaVersion: number; stops: unknown[] };
    expect(d.schemaVersion).toBe(7); expect(d.code).toBeUndefined(); expect(d.stops).toEqual([]);
  });
});
