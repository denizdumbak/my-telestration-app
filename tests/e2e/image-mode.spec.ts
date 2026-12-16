import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { clickOnCanvas, layerNames, openApp, pickTool } from "./helpers";

test("açılış: örnek sahne, hata yok", async ({ page }) => {
  const errors = await openApp(page);
  await expect(page.locator("#layers li")).toHaveCount(13);
  expect(await page.evaluate(() => [(document.getElementById("cv") as HTMLCanvasElement).width, (document.getElementById("cv") as HTMLCanvasElement).height])).toEqual([1600, 900]);
  expect(errors).toEqual([]);
});

test("kısayollar araç seçer; yazı alanında Esc odağı bırakır ve G yeniden çalışır", async ({ page }) => {
  await openApp(page);
  for (const [key, tool] of [["h", "ring"], ["a", "area"], ["o", "arrow"], ["g", "vision"], ["l", "spot"], ["k", "pen"], ["v", "select"]]) {
    await page.keyboard.press(key);
    await expect(page.locator(`#tools button[data-tool=${tool}]`)).toHaveAttribute("aria-pressed", "true");
  }
  await pickTool(page, "label"); await clickOnCanvas(page, [0.3, 0.3]);       // etiket: metin kutusu odak alır
  await expect(page.locator("#textInput")).toBeFocused();
  await page.keyboard.press("g");                                              // yazı olarak girilir, araç değişmez
  await expect(page.locator("#textInput")).toHaveValue(/g$/);
  await page.keyboard.press("Escape");
  await page.keyboard.press("g");
  await expect(page.locator("#tools button[data-tool=vision]")).toHaveAttribute("aria-pressed", "true");
});

test("çizim, geri al / ileri al, çoğalt, sil", async ({ page }) => {
  await openApp(page);
  const n0 = (await layerNames(page)).length;
  await pickTool(page, "ring"); await clickOnCanvas(page, [0.2, 0.8]);
  expect((await layerNames(page)).length).toBe(n0 + 1);
  await page.keyboard.press("Control+z"); expect((await layerNames(page)).length).toBe(n0);
  await page.keyboard.press("Control+y"); expect((await layerNames(page)).length).toBe(n0 + 1);
  await pickTool(page, "select"); await clickOnCanvas(page, [0.2, 0.8]);   // halkayı seç
  await page.keyboard.press("Control+d"); expect((await layerNames(page)).length).toBe(n0 + 2);
  await page.keyboard.press("Delete"); expect((await layerNames(page)).length).toBe(n0 + 1);
});

test("çim maskesi: yerde / üstte anahtarı ve maske önizlemesi hata vermez", async ({ page }) => {
  const errors = await openApp(page);
  await page.evaluate(() => { (document.getElementById("dockRight") as HTMLElement).dataset.open = "true"; });
  await page.locator("#keyOn").uncheck(); await page.locator("#keyOn").check();
  await page.locator("#maskShow").check(); await page.locator("#maskShow").uncheck();
  await page.locator("#sens").fill("80");
  await page.waitForTimeout(400);
  expect(errors).toEqual([]);
});

test("PNG dışa aktarma", async ({ page }) => {
  await openApp(page);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => (document.getElementById("expC") as HTMLElement).click())]);
  expect(dl.suggestedFilename()).toBe("telestrasyon.png");
  const buf = fs.readFileSync((await dl.path())!);
  expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
});

test("proje kaydet (Ctrl+S, aynı dosyaya) ve aç (Ctrl+O) gidiş-dönüş", async ({ page }) => {
  await openApp(page);
  // File System Access API'sini sahte bir dosya ile değiştir
  await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    const store = { text: "", writes: 0 };
    w.__fs = store;
    const handle = { name: "proje.json", async createWritable() { return { async write(d: string) { store.text = d; store.writes++; }, async close() {} }; }, async getFile() { return new File([store.text], "proje.json", { type: "application/json" }); } };
    w.showSaveFilePicker = async () => handle;
    w.showOpenFilePicker = async () => [handle];
  });
  // sayfa FS desteğini yüklemede algılar; bu yüzden sahteyi yerleştirdikten sonra yeniden yükle
  await page.addInitScript(() => {
    const store = { text: "", writes: 0 };
    (window as unknown as Record<string, unknown>).__fs = store;
    const handle = { name: "proje.json", async createWritable() { return { async write(d: string) { store.text = d; store.writes++; }, async close() {} }; }, async getFile() { return new File([store.text], "proje.json", { type: "application/json" }); } };
    (window as unknown as Record<string, unknown>).showSaveFilePicker = async () => handle;
    (window as unknown as Record<string, unknown>).showOpenFilePicker = async () => [handle];
  });
  await page.reload();
  await pickTool(page, "ring"); await clickOnCanvas(page, [0.2, 0.8]);
  const before = (await layerNames(page)).length;
  await page.keyboard.press("Control+s");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __fs: { writes: number } }).__fs.writes)).toBe(1);
  const saved = JSON.parse(await page.evaluate(() => (window as unknown as { __fs: { text: string } }).__fs.text));
  expect(saved.app).toBe("taktik-alan-cizici"); expect(saved.objects.length).toBe(before);
  await page.keyboard.press("Control+s");                                         // ikinci kayıt aynı dosyanın üzerine yazar
  await expect.poll(() => page.evaluate(() => (window as unknown as { __fs: { writes: number } }).__fs.writes)).toBe(2);
  await page.keyboard.press("Control+z");                                          // bir şeyi değiştir
  expect((await layerNames(page)).length).toBe(before - 1);
  await page.keyboard.press("Control+o");
  await expect.poll(async () => (await layerNames(page)).length).toBe(before);
});
