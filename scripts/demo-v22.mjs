// v2.2.0 kanıtı: ekran görüntüleri + kısa demo videosu (aralık çizimi, anahtar kare takibi, oynatma). Kullanım: node scripts/demo-v22.mjs <çıktı klasörü>
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
const out = path.resolve(process.argv[2] || "shots"); fs.mkdirSync(out, { recursive: true });
const FIX = path.resolve("tests/fixtures/pitch.mp4");
const browser = await chromium.launch({ executablePath: process.env.TAC_CHROME || undefined, args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
for (const [w, h, rec] of [[1920, 1080, false], [1280, 720, true]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage(); const errors = [];
  // Playwright'ın video kaydedicisi (ffmpeg) bu ortamda yok: sahneyi kare kare ekran görüntüsüyle kaydedip sistem ffmpeg'iyle birleştiriyoruz
  let cap = false, n = 0; const fdir = out + "/_f"; if (rec) fs.mkdirSync(fdir, { recursive: true });
  const loop = async () => { while (cap) { await page.screenshot({ path: `${fdir}/f${String(n++).padStart(5, "0")}.jpg`, type: "jpeg", quality: 80 }).catch(() => {}); } };
  if (rec) { cap = true; void loop(); } page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://localhost:4173/"); await page.waitForTimeout(500);
  await page.setInputFiles("#file", FIX); await page.waitForFunction(() => document.body.classList.contains("vmode")); await page.waitForTimeout(600);
  const tr = await page.locator("#vTrack").boundingBox();
  const seek = async (f) => { await page.mouse.click(tr.x + tr.width * f, tr.y + tr.height / 2); await page.waitForTimeout(450); };
  const cb = await page.locator("#cv").boundingBox(); const at = (fx, fy) => [cb.x + cb.width * fx, cb.y + cb.height * fy];
  await page.evaluate(() => document.querySelector('#drawKind [data-kind=range]').click()); await page.waitForTimeout(600);
  await seek(0.2);
  await page.keyboard.press("h"); await page.mouse.click(...at(0.3, 0.62)); await page.waitForTimeout(300);
  await page.keyboard.press("g"); await page.mouse.move(...at(0.3, 0.62)); await page.mouse.down(); await page.mouse.move(...at(0.6, 0.5), { steps: 8 }); await page.mouse.up(); await page.keyboard.press("Escape");
  await page.keyboard.press("v"); await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${w}x${h}_1_aralik_cizim.png` });
  await seek(0.75);
  await page.mouse.click(...at(0.3, 0.62)); await page.waitForTimeout(200);
  await page.mouse.move(...at(0.3, 0.62)); await page.mouse.down(); await page.mouse.move(...at(0.7, 0.5), { steps: 14 }); await page.mouse.up(); await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/${w}x${h}_2_anahtar_kare_elmaslar.png` });
  await seek(0.5); await page.screenshot({ path: `${out}/${w}x${h}_3_ara_kare.png` });
  await page.click('.tabs [data-tab=props]'); await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/${w}x${h}_4_ozellikler_aralik.png` });
  if (rec) {
    await seek(0.01); await page.click("#vPlay"); await page.waitForTimeout(4600); await page.click("#vPlay"); await page.waitForTimeout(500);
  }
  cap = false; await page.waitForTimeout(300);
  console.log(w, h, "hata:", errors, "kare:", n);
  await ctx.close();
}
await browser.close();
import { execFileSync } from "node:child_process";
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "10", "-i", `${out}/_f/f%05d.jpg`, "-c:v", "libx264", "-pix_fmt", "yuv420p", `${out}/demo_v2.2.0.mp4`]);
fs.rmSync(out + "/_f", { recursive: true, force: true });
