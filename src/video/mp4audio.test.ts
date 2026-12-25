import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { readAudioTrack, readRuns, sampleRange } from "./mp4audio";

// tests/fixtures/pitch30.mp4: ffprobe ile doğrulanan değerler (1293 AAC paketi, 44,1 kHz mono, ilk paket -1024/44100 sn)
const file = () => new Blob([fs.readFileSync("tests/fixtures/pitch30.mp4")]);
describe("MP4 ses izi okuma", () => {
  it("örnek tablosu ffprobe ile aynı", async () => {
    const t = (await readAudioTrack(file()))!;
    expect(t.codec).toBe("mp4a.40.2"); expect(t.sampleRate).toBe(44100); expect(t.channels).toBe(1); expect(t.description!.length).toBeGreaterThanOrEqual(2);
    expect(t.time.length).toBe(1293);
    expect([t.offset[0], t.size[0]]).toEqual([1041, 153]); expect([t.offset[1], t.size[1]]).toEqual([1211, 161]); expect([t.offset[1292], t.size[1292]]).toEqual([174275, 88]);
    expect(t.time[0]).toBeCloseTo(-0.02322, 4); expect(t.time[1]).toBeCloseTo(0, 5); expect(t.time[1292]).toBeCloseTo(29.97696, 4);
  });
  it("aralık seçimi ve bitişik okuma parçaları", async () => {
    const t = (await readAudioTrack(file()))!;
    const [a, b] = sampleRange(t, 10, 12); expect(t.time[a]).toBeLessThanOrEqual(10); expect(t.time[b]).toBeGreaterThanOrEqual(12 - 0.0001); expect(t.time[a]).toBeGreaterThan(10 - 0.2);
    const runs = readRuns(t, a, b); expect(runs.reduce((s, r) => s + (r.to - r.from + 1), 0)).toBe(b - a + 1);
    runs.forEach((r) => expect(r.end - r.start).toBeLessThan(300 * 1024));       // yalnızca ses baytları okunur, aradaki video değil
  });
  it("ses izi olmayan ya da MP4 olmayan dosya için null", async () => {
    expect(await readAudioTrack(new Blob([new Uint8Array(100)]))).toBeNull();
    expect(await readAudioTrack(new Blob(["not an mp4 at all, just text content here"]))).toBeNull();
  });
});
