/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { openApp } from "./helpers";

// Sürüm ekran görüntüleri (TAC_SHOTS=klasör ile çalışır; aksi halde atlanır): Klipler paneli, Sun modu (lazer, yan şerit), veri matrisi, yapışkan seçim.
const SHOTS = process.env.TAC_SHOTS || "";
test.skip(!SHOTS, "TAC_SHOTS verilmedi");
test.use({ actionTimeout: 8000 });
const FIX30 = path.resolve(process.cwd(), "tests/fixtures/pitch30.mp4");
const seek = async (page: Page, t: number) => { await page.evaluate((x) => new Promise<void>((r) => { const v = (window as any).__tac.video; if (Math.abs(v.currentTime - x) < 1e-3) return r(); v.addEventListener("seeked", () => r(), { once: true }); v.currentTime = x; }), t); await page.waitForTimeout(150); };

for (const [w, h] of [[1920, 1080], [1280, 720]] as const) {
  test(`ekran görüntüleri ${w}x${h}`, async ({ page }) => {
    test.setTimeout(150_000); fs.mkdirSync(SHOTS, { recursive: true });
    await page.setViewportSize({ width: w, height: h });
    await openApp(page); await page.setInputFiles("#file", FIX30); await page.waitForFunction(() => document.body.classList.contains("vmode")); await page.waitForTimeout(500);
    await page.click(".modes [data-mode=code]");
    for (const tm of ["A", "A", "B"]) await page.click(`[data-add-player=${tm}]`);
    for (const [id, no, nm] of [["A1", 9, "Ali Demir"], ["A2", 10, "Veli Kaya"], ["B1", 7, "Mehmet Öz"]] as const) {
      const r = page.locator(`.prow[data-player=${id}]`);
      await r.locator('input[aria-label="İsim"]').fill(nm); await r.locator('input[aria-label="İsim"]').press("Tab");
      await r.locator('input[aria-label="Forma numarası"]').fill(String(no)); await r.locator('input[aria-label="Forma numarası"]').press("Tab");
    }
    // yapışkan seçim açık: etiket ve oyuncu bir kez seçilir, sonraki olaylara uygulanır
    await page.check("#codeSticky"); await page.click('.chip[data-tag="Başarılı"]'); await page.click(".chip[data-player=A1]");
    await seek(page, 4); await page.keyboard.press("4"); await seek(page, 13); await page.keyboard.press("4");
    await page.click('.chip[data-tag="Başarılı"]'); await page.click('.chip[data-tag="Başarısız"]'); await page.click(".chip[data-player=A1]"); await page.click(".chip[data-player=A2]");
    await seek(page, 9); await page.keyboard.press("2"); await seek(page, 18); await page.keyboard.press("3"); await seek(page, 24); await page.keyboard.press("0");
    await seek(page, 21); await page.keyboard.press("5");
    await page.screenshot({ path: path.join(SHOTS, `${w}x${h}_1_yapiskan_secim.png`) });
    // veri matrisi: satır kod, sütun etiket; hücre seçili
    await page.click('summary:has-text("Veri matrisi")'); await page.selectOption("#mxCol", "tag");
    await page.locator("#matrixBox").scrollIntoViewIfNeeded(); await page.locator('#matrix td[data-r="sut"][data-c="Başarılı"]').dispatchEvent("click"); await page.locator("#mxCell").scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOTS, `${w}x${h}_2_veri_matrisi.png`) });
    // klipler: hücreden playlist'e ekle + süzgeçten toplu
    await page.click("#mxAddClips"); await page.click("#mxClear");
    await page.click(".tabs [data-tab=clips]"); await page.click("#clipFromFilter");
    await page.locator("#clipList .clip").nth(1).locator(".cname").fill("Pres sonrası şut"); await page.locator("#clipList .clip").nth(1).locator(".cnote").fill("5 sn içinde top kazanımı"); await page.locator("#clipList .clip").nth(1).locator(".cnote").press("Tab");
    await page.check("#plCards"); await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOTS, `${w}x${h}_3_klipler.png`) });
    // sun modu
    await page.click("#plPresent"); await page.waitForTimeout(600);
    const b = (await page.locator("#pcv").boundingBox())!;
    await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.7);
    for (let i = 0; i < 25; i++) await page.mouse.move(b.x + b.width * (0.3 + i * 0.012), b.y + b.height * (0.7 - Math.sin(i / 5) * 0.08));
    await page.keyboard.press("3"); await page.mouse.click(b.x + b.width * 0.62, b.y + b.height * 0.45);
    await page.keyboard.press("1"); await page.waitForTimeout(100);
    for (let i = 0; i < 12; i++) await page.mouse.move(b.x + b.width * (0.4 + i * 0.015), b.y + b.height * (0.62 - i * 0.012));
    await page.screenshot({ path: path.join(SHOTS, `${w}x${h}_4_sun_modu.png`) });
  });
}
