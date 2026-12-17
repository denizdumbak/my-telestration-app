import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { applyH, fitHomography, type Pt } from "../../src/core/homography";
import { templatePoints } from "../../src/core/pitch";
import { canvasPoint, openApp, pickTool, setKind } from "./helpers";

// 1080p: kalibrasyonlu bağlam (iki kalibrasyon karesi, ara değer) + 2 perspektifli halka + görüş + ızgara (çim maskeli) + büyüteç + mesafe ölçümü oynarken kare aralığı.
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

test("1080p: kalibrasyonlu sahne (perspektif halkalar, görüş, ızgara, büyüteç, ölçüm) oynarken p95 < 20 ms", async ({ page }) => {
  test.skip(!ensureFixture(), "ffmpeg yok: 1080p test videosu üretilemedi");
  test.skip(!!process.env.CI && !process.env.TAC_PERF, "perf testi paylaşımlı CI makinesinde kararsız; TAC_PERF=1 ile açılır");
  test.setTimeout(150_000);
  const errors = await openApp(page);
  await page.setInputFiles("#file", FIX);
  await page.waitForFunction(() => document.body.classList.contains("vmode"), null, { timeout: 30_000 }); await page.waitForTimeout(600);
  const tr = (await page.locator("#vTrack").boundingBox())!;
  const seek = async (f: number) => { await page.mouse.click(tr.x + tr.width * f, tr.y + tr.height / 2); await page.waitForTimeout(500); };
  const corners: Pt[] = [[0, 0], [105, 0], [105, 68], [0, 68]];
  const H0 = fitHomography(corners, [[560, 330], [1500, 320], [1800, 1000], [30, 980]])!, H1 = fitHomography(corners, [[420, 310], [1560, 300], [1900, 1010], [-150, 990]])!;
  const ids = ["l:pf-u", "l:pf-d", "l:sf-u", "l:sf-d", "m:c", "m:u"], tpl = new Map(templatePoints(105, 68).map((t) => [t.id, t.pit]));
  await page.evaluate(({ k0, k1 }) => { const t = (window as any).__tac; t.geo.commitKey(0, k0); t.geo.commitKey(6, k1); }, // eslint-disable-line @typescript-eslint/no-explicit-any
    { k0: ids.map((id) => ({ id, pit: tpl.get(id), img: applyH(H0, tpl.get(id)!) })), k1: ids.map((id) => ({ id, pit: tpl.get(id), img: applyH(H1, tpl.get(id)!) })) });
  await setKind(page, "range"); await seek(0.02);
  const click = async (fx: number, fy: number) => { const p = await canvasPoint(page, fx, fy); await page.mouse.click(p.x, p.y); };
  await pickTool(page, "ring"); await click(0.3, 0.7); await click(0.55, 0.8); await click(0.7, 0.6);
  await pickTool(page, "vision"); { const p = await canvasPoint(page, 0.4, 0.55), q = await canvasPoint(page, 0.55, 0.45); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(q.x, q.y, { steps: 5 }); await page.mouse.up(); }
  await page.keyboard.press("q");
  await pickTool(page, "dist"); { const p = await canvasPoint(page, 0.2, 0.9), q = await canvasPoint(page, 0.5, 0.88); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(q.x, q.y, { steps: 5 }); await page.mouse.up(); }
  await pickTool(page, "lens"); await click(0.75, 0.35);
  await pickTool(page, "select");
  await page.evaluate(() => { for (const o of (window as any).__tac.state.rangeObjs) { o.t0 = 0; o.t1 = 8; } }); // eslint-disable-line @typescript-eslint/no-explicit-any
  const n = await page.evaluate(() => (window as any).__tac.state.rangeObjs.map((o: any) => o.type + (o.pm ? "*" : ""))); // eslint-disable-line @typescript-eslint/no-explicit-any
  console.log("sahne:", n.join(","));
  expect(n.filter((x: string) => x === "ring*")).toHaveLength(3); expect(n).toContain("grid"); expect(n).toContain("lens"); expect(n).toContain("dist");
  await seek(0.02);
  await page.click("#vPlay"); await page.waitForTimeout(1800); await page.click("#vPlay");
  // Ölçüm gürültüsüne karşı en iyi 3 deneme (yazılımsal çizim yapan ortamda ara sıra bir ekran yenilemesi kaçar)
  let st!: Stats, q!: { dropped: number; total: number };
  for (let attempt = 1; attempt <= 3; attempt++) {
    await seek(0.02);
    await page.evaluate(() => { (window as any).__dt = []; }); // eslint-disable-line @typescript-eslint/no-explicit-any
    await page.evaluate(MEASURE);
    await page.click("#vPlay"); await page.waitForTimeout(5000);
    st = await page.evaluate<Stats>("window.__stopMeasure()");
    q = await page.evaluate(() => { const v = (window as any).__tac.video.getVideoPlaybackQuality(); return { dropped: v.droppedVideoFrames, total: v.totalVideoFrames }; }); // eslint-disable-line @typescript-eslint/no-explicit-any
    const dts = await page.evaluate(() => { const d = ((window as any).__dt as number[]).slice().sort((a, b) => a - b); return { n: d.length, p50: d[Math.floor(d.length * 0.5)], p95: d[Math.floor(d.length * 0.95)], max: d[d.length - 1] }; }); // eslint-disable-line @typescript-eslint/no-explicit-any
    console.log("ÇİZİM süresi ms:", JSON.stringify(dts));
    await page.click("#vPlay");
    if (st.p95 < 20 && st.over50 <= 2 && q.dropped <= Math.ceil(q.total * 0.03)) break;
    console.log(`PERF kalibrasyonlu: deneme ${attempt} ölçüt dışı`, JSON.stringify({ ...st, ...q }));
  }
  console.log("PERF kalibrasyonlu:", JSON.stringify({ ...st, ...q }));
  expect(st.p95).toBeLessThan(20); expect(st.over50).toBeLessThanOrEqual(2);
  expect(q.dropped).toBeLessThanOrEqual(Math.ceil(q.total * 0.03));
  expect(errors).toEqual([]);
});
