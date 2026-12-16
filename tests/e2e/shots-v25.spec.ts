import { test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { openApp } from "./helpers";

// Sürüm ekran görüntüleri (TAC_SHOTS=klasör ile çalışır; aksi halde atlanır): Kodla modu, olay satırları, kadro, süzgeç, veri sayımı.
const SHOTS = process.env.TAC_SHOTS || "";
test.skip(!SHOTS, "TAC_SHOTS verilmedi");
const FIX30 = path.resolve(process.cwd(), "tests/fixtures/pitch30.mp4");
const seek = async (page: Page, t: number) => { await page.evaluate((x) => { (window as any).__tac.video.currentTime = x; }, t); await page.waitForTimeout(200); }; // eslint-disable-line @typescript-eslint/no-explicit-any

for (const [w, h] of [[1920, 1080], [1280, 720]] as const) {
  test(`ekran görüntüleri ${w}x${h}`, async ({ page }) => {
    test.setTimeout(120_000); fs.mkdirSync(SHOTS, { recursive: true });
    await page.setViewportSize({ width: w, height: h });
    await openApp(page); await page.setInputFiles("#file", FIX30); await page.waitForFunction(() => document.body.classList.contains("vmode")); await page.waitForTimeout(500);
    await page.click(".modes [data-mode=code]");
    for (const [tm, no, nm] of [["A", 9, "Ali Demir"], ["A", 10, "Veli Kaya"], ["B", 7, "Mehmet Öz"]] as const) await page.click(`[data-add-player=${tm}]`), void no, void nm;
    for (const [id, no, nm] of [["A1", 9, "Ali Demir"], ["A2", 10, "Veli Kaya"], ["B1", 7, "Mehmet Öz"]] as const) {
      const r = page.locator(`.prow[data-player=${id}]`);
      await r.locator('input[aria-label="İsim"]').fill(nm); await r.locator('input[aria-label="İsim"]').press("Tab");
      await r.locator('input[aria-label="Forma numarası"]').fill(String(no)); await r.locator('input[aria-label="Forma numarası"]').press("Tab");
    }
    const ids = await page.evaluate(() => (window as any).__tac.code.st.roster.map((p: any) => p.id)); // eslint-disable-line @typescript-eslint/no-explicit-any
    const code = async (t: number, key: string, tags: string[] = [], pl: string[] = []) => {
      await seek(page, t); await page.keyboard.press("Escape"); for (const x of tags) await page.click(`.chip[data-tag="${x}"]`); for (const p of pl) await page.click(`.chip[data-player=${p}]`); await page.keyboard.press(key);
    };
    await code(4, "4", ["Başarılı"], [ids[0]]); await code(9, "2", ["Başarısız"], [ids[1]]); await code(13, "3", ["Başarılı"], [ids[2]]);
    await code(17, "4", ["Başarısız"], [ids[0]]); await code(21, "5", [], []); await code(24, "0", ["Başarılı"], [ids[0]]);
    await seek(page, 6); await page.keyboard.press("1"); await seek(page, 11); await page.keyboard.press("1"); await seek(page, 18); await page.keyboard.press("1");
    await seek(page, 8); await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOTS, `${w}x${h}_1_kodla.png`) });
    await page.click('.ev-row[data-cat=sut] .ev-bar >> nth=0'); await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, `${w}x${h}_2_secili_olay.png`) });
    await page.click("#codeEdit"); await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(SHOTS, `${w}x${h}_3_duzenle.png`) });
    await page.click("#codeEdit"); await page.click('summary:has-text("Veri sayımı")'); await page.click('[data-fcat=sut]'); await page.evaluate(() => document.querySelector('summary')?.scrollIntoView());
    await page.locator('[data-sec=matrix]').scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOTS, `${w}x${h}_4_suzgec_matris.png`) });
  });
}
