import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { canvasPoint, openApp } from "./helpers";

// 1080p videoda oynatma ve çizim sırasında kare kaybı ölçümü. ffmpeg yoksa atlanır.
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

test("1080p: oynatma sırasında çizim ve arayüz kare düşürmez", async ({ page }) => {
  test.skip(!ensureFixture(), "ffmpeg yok: 1080p test videosu üretilemedi");
  test.setTimeout(120_000);
  const errors = await openApp(page);
  await page.setInputFiles("#file", FIX);
  await page.waitForFunction(() => document.body.classList.contains("vmode"), null, { timeout: 30_000 }); await page.waitForTimeout(600);
  expect(await page.evaluate(() => [(document.getElementById("cv") as HTMLCanvasElement).width, (document.getElementById("cv") as HTMLCanvasElement).height])).toEqual([1920, 1080]);
  // bir durak + birkaç çizim (halka, spotlight, görüş)
  const tr = (await page.locator("#vTrack").boundingBox())!; await page.mouse.click(tr.x + tr.width * 0.6, tr.y + tr.height / 2); await page.waitForTimeout(400);
  for (const [k, a, b] of [["h", [0.3, 0.6], null], ["l", [0.5, 0.7], null], ["g", [0.3, 0.6], [0.8, 0.45]]] as const) {
    await page.keyboard.press(k); const p = await canvasPoint(page, a[0], a[1]);
    if (b) { const q = await canvasPoint(page, b[0], b[1]); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(q.x, q.y, { steps: 6 }); await page.mouse.up(); await page.keyboard.press("Escape"); }
    else await page.mouse.click(p.x, p.y);
  }
  await page.keyboard.press("v");
  // 1) kaynak başından oynat (durağa kadar saf video, sonra donma): kare aralıkları
  await page.mouse.click(tr.x + 2, tr.y + tr.height / 2); await page.waitForTimeout(400);
  await page.evaluate(MEASURE);
  await page.click("#vPlay"); await page.waitForTimeout(3500);                          // 4.8 sn'deki durağa kadar
  const play = await page.evaluate<Stats>("window.__stopMeasure()");
  const q1 = await page.evaluate(() => { const v = (window as unknown as { __tac: { video: HTMLVideoElement } }).__tac.video.getVideoPlaybackQuality(); return { dropped: v.droppedVideoFrames, total: v.totalVideoFrames }; });
  await page.click("#vPlay");
  // 2) çizim sırasında: seç aracıyla halkayı sürükle (her harekette tam sahne yeniden çizilir)
  await page.evaluate(MEASURE);
  const a = await canvasPoint(page, 0.3, 0.6);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  for (let i = 0; i < 90; i++) { await page.mouse.move(a.x + i * 3, a.y - Math.sin(i / 8) * 40); await page.waitForTimeout(8); }
  await page.mouse.up();
  const draw = await page.evaluate<Stats>("window.__stopMeasure()");
  console.log("PERF oynatma:", JSON.stringify({ ...play, ...q1 })); console.log("PERF çizim:", JSON.stringify(draw));
  // ölçüt: 30 fps video için kare aralığı p95 ≤ 34 ms ve 50 ms'yi aşan kare yok denecek kadar az; videonun kendi düşen karesi yok
  expect(play.p95).toBeLessThan(34); expect(play.over50).toBeLessThanOrEqual(2);
  expect(q1.dropped).toBeLessThanOrEqual(Math.ceil(q1.total * 0.01));
  expect(draw.p95).toBeLessThan(34); expect(draw.over50).toBeLessThanOrEqual(2);
  expect(errors).toEqual([]);
});
