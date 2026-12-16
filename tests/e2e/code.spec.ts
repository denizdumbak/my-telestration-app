import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { openApp } from "./helpers";

const FIX30 = path.resolve(process.cwd(), "tests/fixtures/pitch30.mp4");
async function loadVideo(page: Page) {
  await page.setInputFiles("#file", FIX30);
  await page.waitForFunction(() => document.body.classList.contains("vmode"), null, { timeout: 15_000 });
  await page.waitForTimeout(400);
}

const evs = (page: Page) => page.evaluate(() => (window as unknown as { __tac: { code: { st: { events: { id: number; cat: string; t: number; t0: number; t1: number; open?: boolean; tags: string[]; players: string[] }[] } } } }).__tac.code.st.events);
test.setTimeout(60_000);
test.use({ actionTimeout: 8000 });
const seek = async (page: Page, t: number) => { await page.evaluate((x) => { (window as unknown as { __tac: { video: HTMLVideoElement } }).__tac.video.currentTime = x; }, t); await page.waitForTimeout(250); };
async function codeMode(page: Page) { await openApp(page); await loadVideo(page); await page.click(".modes [data-mode=code]"); await expect(page.locator("#modeScreen")).toBeHidden(); }

test.describe("kodlama (Faz 3a)", () => {
  test("kısayolla anlık olay ve toggle olay; ön/arka süre hesabı; olay satırı çizilir", async ({ page }) => {
    const errors = await openApp(page); await loadVideo(page); await page.click(".modes [data-mode=code]");
    await expect(page.locator("#tab-code")).toBeVisible();
    await seek(page, 3);
    await page.keyboard.press("4");                      // Şut: ön 8 (3'ten sonra 0'a kırpılır), arka 4
    let e = await evs(page); expect(e).toHaveLength(1); expect(e[0].cat).toBe("sut"); expect(e[0].t0).toBe(0); expect(e[0].t1).toBeGreaterThan(6.9);
    await seek(page, 5); await page.keyboard.press("1");   // Pres toggle başlat
    e = await evs(page); expect(e).toHaveLength(2); expect(e[1].open).toBe(true); expect(e[1].t0).toBeCloseTo(3, 0);
    await expect(page.locator('.cbtn[data-code=pres]')).toHaveClass(/open/);
    await seek(page, 6.5); await page.keyboard.press("1");  // kapat
    e = await evs(page); expect(e).toHaveLength(2); expect(e[1].open).toBe(false); expect(e[1].t1).toBeCloseTo(6.5, 0);
    await expect(page.locator('.ev-row[data-cat=sut] .ev-bar')).toHaveCount(1);
    await expect(page.locator('.ev-row[data-cat=pres] .ev-bar')).toHaveCount(1);
    await expect(page.locator('.ev-row')).toHaveCount(10);        // her kategori ayrı satır
    expect(errors).toEqual([]);
  });

  test("olay çubuğu: tıklayınca o ana gider, sürüklenir ve boyutlandırılır, Delete siler", async ({ page }) => {
    await codeMode(page); await seek(page, 5); await page.keyboard.press("2");
    const bar = page.locator('.ev-row[data-cat=top-kaybi] .ev-bar'); await expect(bar).toHaveCount(1);
    const e0 = (await evs(page))[0];
    await seek(page, 0);
    let b = (await bar.boundingBox())!; await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(400);
    expect(await page.evaluate(() => (window as unknown as { __tac: { video: HTMLVideoElement } }).__tac.video.currentTime)).toBeCloseTo(e0.t0, 1);
    b = (await bar.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + 40, b.y + b.height / 2, { steps: 6 }); await page.mouse.up();
    const e1 = (await evs(page))[0]; expect(e1.t0).toBeGreaterThan(e0.t0); expect(e1.t1 - e1.t0).toBeCloseTo(e0.t1 - e0.t0, 1);
    b = (await bar.boundingBox())!;      // sağ kenardan uzat
    await page.mouse.move(b.x + b.width - 2, b.y + b.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width + 30, b.y + b.height / 2, { steps: 6 }); await page.mouse.up();
    const e2 = (await evs(page))[0]; expect(e2.t1).toBeGreaterThan(e1.t1);
    await page.keyboard.press("Delete"); expect(await evs(page)).toHaveLength(0); await expect(bar).toHaveCount(0);
  });

  test("kısayol düzenleme, lead/lag, kadro, etiket ve süzgeç", async ({ page }) => {
    await codeMode(page);
    await page.click("#codeEdit");
    const row = page.locator('.crow[data-code=gol]');
    await row.locator("input.keyin").click(); await page.keyboard.press("g");
    await row.locator('input[aria-label="Ön süre (sn)"]').fill("2"); await row.locator('input[aria-label="Ön süre (sn)"]').press("Tab");
    await row.locator('input[aria-label="Arka süre (sn)"]').fill("1"); await row.locator('input[aria-label="Arka süre (sn)"]').press("Tab");
    await page.click("#codeEdit");
    await page.click('[data-add-player=A]'); await page.click('[data-add-player=A]');
    await page.locator('.prow[data-player=A1] input[aria-label="İsim"]').fill("Ali"); await page.locator('.prow[data-player=A1] input[aria-label="İsim"]').press("Tab");
    await page.locator('.prow[data-player=A2] input[aria-label="İsim"]').fill("Veli"); await page.locator('.prow[data-player=A2] input[aria-label="İsim"]').press("Tab");
    await seek(page, 4);
    await page.click('.chip[data-tag="Başarılı"]'); await page.click('.chip[data-player=A1]');
    await page.keyboard.press("g");                      // Gol: yeni kısayol
    let e = await evs(page); expect(e).toHaveLength(1); expect(e[0].cat).toBe("gol"); expect(e[0].t0).toBeCloseTo(2, 1); expect(e[0].t1).toBeCloseTo(5, 1);
    expect(e[0].tags).toEqual(["Başarılı"]); expect(e[0].players).toEqual(["A1"]);
    await seek(page, 8); await page.keyboard.press("Escape"); await page.keyboard.press("4"); await page.keyboard.press("4");
    expect(await evs(page)).toHaveLength(3);
    await page.click('[data-fcat=sut]'); await expect(page.locator("#filterInfo")).toHaveText("2 / 3 olay gösteriliyor");
    await expect(page.locator(".ev-row[data-cat=gol] .ev-bar")).toHaveCount(0);       // süzgeç satırı da boşaltır
    await expect(page.locator(".ev-row[data-cat=sut] .ev-bar")).toHaveCount(2);
    await page.click("#filterClear"); await page.click('[data-fplayer=A1]'); await expect(page.locator("#filterInfo")).toHaveText("1 / 3 olay gösteriliyor");
  });

  test("CSV ve XML dışa aktar → temizle → içe aktar gidiş-dönüş; şablon JSON", async ({ page }, info) => {
    await codeMode(page); await seek(page, 5);
    await page.click('[data-add-player=B]'); await page.locator('.prow[data-player=B1] input[aria-label="İsim"]').fill("Mehmet"); await page.locator('.prow[data-player=B1] input[aria-label="İsim"]').press("Tab");
    await page.click('.chip[data-player=B1]'); await page.click('.chip[data-tag="Sol"]'); await page.keyboard.press("3");
    await seek(page, 9); await page.keyboard.press("4");
    const before = await evs(page); expect(before).toHaveLength(2);
    void info; const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tac-io-"));
    await page.click('summary:has-text("İçe / dışa aktar")');
    const dl = async (id: string, f: string) => { const [d] = await Promise.all([page.waitForEvent("download"), page.click(id)]); const p = path.join(dir, f); await d.saveAs(p); return p; };
    const csv = await dl("#expCsv", "o.csv"), xml = await dl("#expXml", "o.xml"), tpl = await dl("#expTpl", "t.json");
    expect(fs.readFileSync(csv, "utf8")).toContain("kategori"); expect(fs.readFileSync(xml, "utf8")).toContain("<ALL_INSTANCES>");
    const norm = (x: Awaited<ReturnType<typeof evs>>) => x.map((e) => [e.cat, e.t0, e.t1, e.tags, e.players]);
    for (const f of [csv, xml]) {
      await page.evaluate(() => { const c = (window as unknown as { __tac: { code: { st: { events: unknown[] } } } }).__tac.code; c.st.events.length = 0; });
      await page.setInputFiles("#codeImport", f); await page.waitForTimeout(300);
      expect(norm(await evs(page))).toEqual(norm(before));
    }
    await page.setInputFiles("#codeImport", tpl); await expect(page.locator("#codePanel .cbtn")).toHaveCount(10);
    // v6 projesi kaydedilip yeniden açılır
    const data = await page.evaluate(() => { const t = (window as unknown as { __tac: { code: { st: unknown } } }).__tac; return JSON.stringify(t.code.st); });
    expect(JSON.parse(data).events).toHaveLength(2);
  });

  test("proje v6 kaydı: olaylar ve kadro projeyle geri gelir; v5 projesi açılır", async ({ page }) => {
    await codeMode(page); await seek(page, 5); await page.keyboard.press("4");
    const json = await page.evaluate(() => (window as unknown as { __tac: { projectData(): string } }).__tac.projectData());
    const d = JSON.parse(json); expect(d.schemaVersion).toBe(7); expect(d.code.events).toHaveLength(1);
    // v5 (kodsuz) dosya aynı videoyla açılınca olaylar sıfırlanır ve uygulama hata vermez
    const v5 = { ...d, schemaVersion: 5 }; delete v5.code;
    await page.evaluate((txt) => (window as unknown as { __tac: { openProject(f: File): void } }).__tac.openProject(new File([txt], "eski.json")), JSON.stringify(v5));
    await page.waitForTimeout(800); expect(await evs(page)).toHaveLength(0); await expect(page.locator("#codePanel .cbtn")).toHaveCount(10);
    await page.evaluate((txt) => (window as unknown as { __tac: { openProject(f: File): void } }).__tac.openProject(new File([txt], "yeni.json")), json);
    await page.waitForTimeout(800); expect(await evs(page)).toHaveLength(1);
  });

  test("etiket metni kadrodan seçilir", async ({ page }) => {
    await openApp(page);
    await page.click(".modes [data-mode=code]"); await page.click('[data-add-player=A]');
    await page.locator('.prow[data-player=A1] input[aria-label="İsim"]').fill("Ali"); await page.locator('.prow[data-player=A1] input[aria-label="İsim"]').press("Tab");
    await page.click(".modes [data-mode=draw]"); await page.click(".tabs [data-tab=props]");
    await page.evaluate(() => (document.querySelector("#tools button[data-tool=label]") as HTMLElement).click());
    const b = (await page.locator("#cv").boundingBox())!; await page.mouse.click(b.x + b.width * 0.3, b.y + b.height * 0.3);
    await page.locator("#rosterPick").selectOption("A1");
    await expect(page.locator("#textInput")).toHaveValue("(1) Ali");
  });
});

test("kodlama gecikmesi: 1080p video oynarken tuş → olay görünür < 50 ms", async ({ page }) => {
  const f = "/tmp/tac-pitch-1080p.mp4";
  if (!fs.existsSync(f)) execFileSync("sh", [path.resolve("scripts/make-fixture-1080.sh"), f]);
  await openApp(page); await page.setInputFiles("#file", f); await page.waitForFunction(() => document.body.classList.contains("vmode"), null, { timeout: 20_000 }); await page.waitForTimeout(500);
  await page.click(".modes [data-mode=code]"); await page.click("#vPlay"); await page.waitForTimeout(800);
  const lat = await page.evaluate(async () => {
    const out: number[] = [];
    for (let i = 0; i < 12; i++) {
      const n0 = document.querySelectorAll('.ev-row[data-cat=sut] .ev-bar').length;
      const t0 = performance.now();
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "4", bubbles: true }));
      const n1 = document.querySelectorAll('.ev-row[data-cat=sut] .ev-bar').length;
      if (n1 > n0) { await new Promise((r) => requestAnimationFrame(() => r(0))); out.push(performance.now() - t0); }
      await new Promise((r) => setTimeout(r, 120));
    }
    return out;
  });
  expect(lat.length).toBeGreaterThanOrEqual(10);
  const sorted = [...lat].sort((a, b) => a - b), p95 = sorted[Math.floor(sorted.length * 0.95) - 1] ?? sorted[sorted.length - 1];
  console.log("tuş→olay (ilk boyama dahil) ms:", sorted.map((x) => x.toFixed(1)).join(" "), "p95", p95.toFixed(1));
  expect(p95).toBeLessThan(50);
});
