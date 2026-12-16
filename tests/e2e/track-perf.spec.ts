import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { canvasPoint, openApp, pickTool, setKind } from "./helpers";

// 1080p: iki takip edilen halka + bir alan (aralık çizimleri, çim maskesi açık) oynarken kare aralığı. ffmpeg yoksa atlanır.
const FIX = path.join(os.tmpdir(), "tac-pitch-1080p.mp4");
function ensureFixture(): boolean {
  if (fs.existsSync(FIX)) return true;
  try { execFileSync("sh", [path.resolve("scripts/make-fixture-1080.sh"), FIX], { stdio: "ignore" }); return fs.existsSync(FIX); } catch (_) { return false; }
}
interface Stats { frames: number; p50: number; p95: number; max: number; over50: number; seconds: number }
const MEASURE = `(() => {
  const w = window; w.__frames = []; let last = performance.now(), run = true;
  const tick = (now) => { w.__frames.push(now - last); last = now; if (run) requestAnimationFrame(tick); };
  requestAnimationFrame(tick); w.__stopMeasure = () => { run = false; const f = w.__frames.slice(2).sort((a, b) => a - b);
    const q = (p) => f[Math.min(f.length - 1, Math.floor(f.length * p))];
    return { frames: f.length, p50: q(0.5), p95: q(0.95), max: f[f.length - 1], over50: f.filter((x) => x > 50).length, seconds: f.reduce((a, b) => a + b, 0) / 1000 }; };
})()`;

test("1080p: iki takip edilen halka + bir alan oynarken p95 < 20 ms (kare maskesi dahil)", async ({ page }) => {
  test.skip(!ensureFixture(), "ffmpeg yok: 1080p test videosu üretilemedi");
  test.skip(!!process.env.CI && !process.env.TAC_PERF, "perf testi paylaşımlı CI makinesinde kararsız; TAC_PERF=1 ile açılır");
  test.setTimeout(150_000);
  const errors = await openApp(page);
  await page.setInputFiles("#file", FIX);
  await page.waitForFunction(() => document.body.classList.contains("vmode"), null, { timeout: 30_000 }); await page.waitForTimeout(600);
  const tr = (await page.locator("#vTrack").boundingBox())!;
  const seek = async (f: number) => { await page.mouse.click(tr.x + tr.width * f, tr.y + tr.height / 2); await page.waitForTimeout(500); };
  await setKind(page, "range"); await seek(0.05);
  const click = async (fx: number, fy: number) => { const p = await canvasPoint(page, fx, fy); await page.mouse.click(p.x, p.y); };
  await pickTool(page, "area"); for (const [x, y] of [[0.15, 0.5], [0.6, 0.5], [0.6, 0.85], [0.15, 0.85]]) await click(x, y); await page.keyboard.press("Enter");
  await pickTool(page, "ring"); await click(0.3, 0.6); await click(0.5, 0.7);
  await pickTool(page, "select");
  await seek(0.4);                                                    // ~3.2 sn: iki halkayı taşı → anahtar kareler
  for (const [a, b] of [[[0.3, 0.6], [0.45, 0.55]], [[0.5, 0.7], [0.65, 0.75]]] as const) {
    const p = await canvasPoint(page, a[0], a[1]), q = await canvasPoint(page, b[0], b[1]);
    await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(q.x, q.y, { steps: 6 }); await page.mouse.up();
  }
  const info = await page.evaluate(() => { const s = (window as unknown as { __tac: { state: { rangeObjs: { type: string; kf?: unknown[]; t0: number; t1: number }[] } } }).__tac.state; return s.rangeObjs.map((o) => ({ type: o.type, kf: o.kf ? o.kf.length : 0, t0: o.t0, t1: o.t1 })); });
  expect(info.filter((o) => o.type === "ring" && o.kf === 2)).toHaveLength(2); expect(info.filter((o) => o.type === "area")).toHaveLength(1);
  await seek(0.03);
  await page.click("#vPlay"); await page.waitForTimeout(1800); await page.click("#vPlay");   // ısınma: çözücü ve JIT soğuk başlamasın
  // Ölçüm gürültüsüne karşı en iyi 3 deneme: yazılımsal çizim yapan bu ortamda ara sıra bir ekran yenilemesi kaçar; ölçüt tutarlı biçimde aşılıyorsa 3 denemede de aşılır.
  let st!: Stats, q!: { dropped: number; total: number; masks: number; t: number };
  for (let attempt = 1; attempt <= 3; attempt++) {
    await seek(0.03);
    await page.evaluate(MEASURE); await page.evaluate(() => { (window as unknown as { __tac: { frameMaskStats: { computed: number } } }).__tac.frameMaskStats.computed = 0; });
    await page.click("#vPlay"); await page.waitForTimeout(4300);          // aralığın tamamı: giriş, takip, çıkış
    st = await page.evaluate<Stats>("window.__stopMeasure()");
    q = await page.evaluate(() => { const t = (window as unknown as { __tac: { video: HTMLVideoElement; frameMaskStats: { computed: number } } }).__tac; const v = t.video.getVideoPlaybackQuality(); return { dropped: v.droppedVideoFrames, total: v.totalVideoFrames, masks: t.frameMaskStats.computed, t: t.video.currentTime }; });
    await page.click("#vPlay");
    if (st.p95 < 20 && st.over50 <= 2 && q.dropped <= Math.ceil(q.total * 0.02)) break;
    console.log(`PERF takip: deneme ${attempt} ölçüt dışı`, JSON.stringify({ ...st, ...q }));
  }
  console.log("PERF takip:", JSON.stringify({ ...st, ...q }));
  expect(q.masks).toBeGreaterThan(20);                                 // maske her karede gerçekten güncellendi
  expect(q.masks).toBeLessThan(st.frames);                             // ama 60 Hz ekranda 30 fps videonun aynı karesi için yeniden hesaplanmadı
  expect(st.p95).toBeLessThan(20); expect(st.over50).toBeLessThanOrEqual(2);
  expect(q.dropped).toBeLessThanOrEqual(Math.ceil(q.total * 0.02));
  expect(errors).toEqual([]);
});
