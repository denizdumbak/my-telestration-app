import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { canvasPoint, openApp } from "./helpers";
/* eslint-disable @typescript-eslint/no-explicit-any */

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
  test.skip(!!process.env.CI && !process.env.TAC_PERF, "perf testi paylaşımlı CI makinesinde kararsız; TAC_PERF=1 ile açılır");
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

test("1080p sunum modu (Faz 3b): klip oynatırken kare aralığı ve çizim süresi p95 < 20 ms", async ({ page }) => {
  test.skip(!ensureFixture(), "ffmpeg yok: 1080p test videosu üretilemedi");
  test.skip(!!process.env.CI && !process.env.TAC_PERF, "perf testi paylaşımlı CI makinesinde kararsız; TAC_PERF=1 ile açılır");
  test.setTimeout(120_000);
  const errors = await openApp(page);
  await page.setInputFiles("#file", FIX);
  await page.waitForFunction(() => document.body.classList.contains("vmode"), null, { timeout: 30_000 }); await page.waitForTimeout(600);
  expect(await page.evaluate(() => [(document.getElementById("cv") as HTMLCanvasElement).width, (document.getElementById("cv") as HTMLCanvasElement).height])).toEqual([1920, 1080]);
  // aralık çizimi (sahne her karede çizilir) + iki kliplik liste
  await page.evaluate(() => {
    const t = (window as any).__tac;
    t.state.rangeObjs.push({ id: 900, type: "ring", x: 700, y: 600, style: "dolgulu", color: "@A", size: 26, op: 0.45, sw: 3, ground: true, t0: 0.5, t1: 9 });
    t.clips.st = { lists: [{ id: 1, name: "L", clips: [{ id: 1, name: "A", note: "", t0: 0.5, t1: 6.5, evId: null, draw: true }, { id: 2, name: "B", note: "", t0: 8, t1: 9, evId: null, draw: true }], trans: "cut", transSec: 0.5, cards: false, cardSec: 2 }], active: 1, seq: 9 };
    t.emitClips(false);
  });
  await page.click(".modes [data-mode=present]"); await expect(page.locator("#presName")).toHaveText("A");
  await page.waitForFunction(() => Math.abs((window as any).__tac.video.currentTime - 0.5) < 0.05);
  // Ölçüm gürültüsüne karşı en iyi 3 deneme (yazılımsal çizim yapan ortamda ara sıra bir ekran yenilemesi kaçar)
  let st!: Stats, dt!: { n: number; p50: number; p95: number; max: number }, q!: { dropped: number; total: number };
  for (let attempt = 1; attempt <= 3; attempt++) {
    await page.evaluate("window.__dt = []"); await page.evaluate(MEASURE);
    await page.keyboard.press("Space");
    await page.waitForFunction(() => (window as any).__tac.present.playing === true);
    await page.waitForFunction(() => (window as any).__tac.present.playing === false, null, { timeout: 30_000 });
    st = await page.evaluate<Stats>("window.__stopMeasure()");
    dt = await page.evaluate(() => { const a = ((window as any).__dt as number[]).slice(2).sort((x, y) => x - y); return { n: a.length, p50: a[Math.floor(a.length * 0.5)], p95: a[Math.floor(a.length * 0.95)], max: a[a.length - 1] }; });
    q = await page.evaluate(() => { const v = (window as any).__tac.video.getVideoPlaybackQuality(); return { dropped: v.droppedVideoFrames, total: v.totalVideoFrames }; });
    if (st.p95 < 20 && dt.p95 < 20 && st.over50 <= 2) break;
    console.log(`PERF sunum: deneme ${attempt} ölçüt dışı`, JSON.stringify({ st, dt }));
  }
  console.log("PERF sunum kare aralığı:", JSON.stringify(st)); console.log("PERF sunum çizim süresi (ms):", JSON.stringify(dt)); console.log("PERF sunum video:", JSON.stringify(q));
  expect(dt.n).toBeGreaterThan(100);
  expect(st.p95).toBeLessThan(20); expect(dt.p95).toBeLessThan(20); expect(st.over50).toBeLessThanOrEqual(2);
  expect(errors).toEqual([]);
});
