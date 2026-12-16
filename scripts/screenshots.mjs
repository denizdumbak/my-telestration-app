// Görsel kanıt: 1920x1080 ve 1280x720 ekran görüntüleri (görüntü modu, video modu, odak modu, araç grubu menüsü).
// Kullanım: npm run build && npx vite preview --port 4173 & node scripts/screenshots.mjs [çıktı klasörü]
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const out = path.resolve(process.argv[2] || "shots");
fs.mkdirSync(out, { recursive: true });
const FIX = path.resolve("tests/fixtures/pitch.mp4");
const browser = await chromium.launch({ executablePath: process.env.TAC_CHROME || undefined, args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
for (const [w, h] of [[1920, 1080], [1280, 720]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://localhost:4173/"); await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/${w}x${h}_1_goruntu.png` });
  // araç grubu menüsü (sağ tık)
  await page.click('#toolbar button[data-group=player]', { button: "right" }); await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/${w}x${h}_2_arac_grubu.png` });
  await page.keyboard.press("Escape");
  // video + durak
  await page.setInputFiles("#file", FIX); await page.waitForFunction(() => document.body.classList.contains("vmode")); await page.waitForTimeout(500);
  const tr = (await page.locator("#vTrack").boundingBox());
  await page.mouse.click(tr.x + tr.width * 0.4, tr.y + tr.height / 2); await page.waitForTimeout(400);
  const cb = await page.locator("#cv").boundingBox(); const at = (fx, fy) => [cb.x + cb.width * fx, cb.y + cb.height * fy];
  await page.evaluate(() => document.querySelector("#toolbar button[data-group=player]").click());
  await page.mouse.click(...at(0.40, 0.62));
  await page.keyboard.press("g"); await page.mouse.move(...at(0.40, 0.62)); await page.mouse.down(); await page.mouse.move(...at(0.8, 0.5), { steps: 6 }); await page.mouse.up(); await page.keyboard.press("Escape");
  await page.keyboard.press("v"); await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${w}x${h}_3_video.png` });
  await page.click('.tabs [data-tab=layers]'); await page.waitForTimeout(150);
  await page.screenshot({ path: `${out}/${w}x${h}_4_katmanlar.png` });
  // odak modu
  await page.keyboard.press("f"); await page.waitForTimeout(500);
  await page.keyboard.press("m"); await page.keyboard.press("n"); await page.keyboard.press("p"); await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${w}x${h}_5_odak.png` });
  console.log(w, h, "hata:", errors);
  await ctx.close();
}
await browser.close();
