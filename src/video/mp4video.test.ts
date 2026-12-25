import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { readVideoTrack, videoSpan } from "./mp4video";

// tests/fixtures/pitch30.mp4: ffprobe ile doğrulanan değerler (900 H.264 paketi, 60 anahtar kare, B kareli: pts sırası dts'den farklı)
const file = () => new Blob([fs.readFileSync("tests/fixtures/pitch30.mp4")]);
describe("MP4 video izi okuma", () => {
  it("örnek tablosu, gösterim zamanları ve anahtar kareler ffprobe ile aynı", async () => {
    const t = (await readVideoTrack(file()))!;
    expect(t.codec).toMatch(/^avc1\.[0-9a-f]{6}$/); expect([t.width, t.height]).toEqual([640, 360]); expect(t.pts.length).toBe(900); expect(t.sync.length).toBe(60);
    expect([t.offset[0], t.size[0]]).toEqual([48, 960]); expect([t.offset[1], t.size[1]]).toEqual([1008, 33]);
    expect(t.pts[0]).toBeCloseTo(0, 5); expect(t.pts[1]).toBeCloseTo(0.133333, 5); expect(t.pts[2]).toBeCloseTo(0.066667, 5);   // B karesi: pts, kod çözme sırasından farklı
    expect([t.offset[899], t.size[899]]).toEqual([173973, 19]); expect(t.pts[899]).toBeCloseTo(29.933333, 5);
    expect(t.sorted[899]).toBeGreaterThan(29.9); expect(t.sorted[0]).toBeCloseTo(0, 5);
  });
  it("aralık: a anındaki kareden önceki anahtar kareden başlar, b'den sonra yeniden sıralama payı kadar uzanır", async () => {
    const t = (await readVideoTrack(file()))!;
    const s = videoSpan(t, 10.02, 12); expect(t.sync.includes(s.first)).toBe(true); expect(t.pts[s.first]).toBeLessThanOrEqual(s.start + 1e-6);
    expect(s.start).toBeLessThanOrEqual(10.02); expect(s.start).toBeGreaterThan(10.02 - 0.1);          // a anında gösterilen kare
    expect(t.pts[s.last]).toBeGreaterThan(12); expect(s.last - s.first).toBeGreaterThan(50);
    expect(videoSpan(t, 0, 1).first).toBe(0);
    const end = videoSpan(t, 29, 31); expect(end.last).toBe(899);
  });
  it("video izi olmayan ya da H.264 olmayan dosya için null", async () => {
    expect(await readVideoTrack(new Blob([new Uint8Array(64)]))).toBeNull();
  });
});
