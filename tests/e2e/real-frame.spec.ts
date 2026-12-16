import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { canvasPoint, openApp, pickTool } from "./helpers";
import type { Pt } from "../../src/core/homography";

// Gerçek maç karesi (Aston Villa - Man City, 1024x576). Noktalar karedeki çizgilerden elle okundu (görüntü pikseli).
// Sol kale; "alt" (Y büyük) yakın taraf. Kale alanı: G1/G2 gol çizgisi köşeleri, F1/F2 ön köşeleri. Ceza sahası ön köşeleri P1 (yakın), P2 (uzak).
const FRAME = path.resolve(process.cwd(), "tests/fixtures/mac-karesi.png");
const PT: Record<string, Pt> = { "l:sg-d": [10, 187.5], "l:sf-d": [118.5, 202], "l:sf-u": [345, 122], "l:sg-u": [259, 111.25], "l:pf-d": [176, 313], "l:pf-u": [628, 103.5], postN: [93, 160.75], postF: [193.75, 130] };
const SHOTS = process.env.TAC_SHOTS || "";   // ekran görüntüsü klasörü (sürüm paketi için)

async function load(page: Page) {
  await page.setInputFiles("#file", FRAME);
  await page.waitForFunction(() => (document.getElementById("cv") as HTMLCanvasElement).width === 1024 && !(window as any).__tac.state.isSample); // eslint-disable-line @typescript-eslint/no-explicit-any
  await page.waitForTimeout(200);
}
const toPage = (page: Page, p: Pt) => canvasPoint(page, p[0] / 1024, p[1] / 576);
async function clickImg(page: Page, p: Pt) { const q = await toPage(page, p); await page.mouse.click(q.x, q.y); }
async function dragImg(page: Page, a: Pt, b: Pt) { const p = await toPage(page, a), q = await toPage(page, b); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(q.x, q.y, { steps: 8 }); await page.mouse.up(); }
const lastDist = (page: Page) => page.evaluate(() => { const t = (window as any).__tac, o = t.state.objects.filter((x: any) => x.type === "dist").pop(); return t.measure.measureDist(o).value as number; }); // eslint-disable-line @typescript-eslint/no-explicit-any
const shot = async (page: Page, name: string) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name) }); } };

test("gerçek maç karesi: kale alanıyla kalibrasyon, ceza sahası genişliği (40,32 m) ve kale genişliği (7,32 m) ölçümü", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1600, height: 900 });
  const errors = await openApp(page); await load(page);
  await pickTool(page, "calib");
  for (const id of ["l:sg-d", "l:sg-u", "l:sf-d", "l:sf-u"]) { await page.selectOption("#calPoint", id); await clickImg(page, PT[id]); }
  await expect(page.locator("#calStatus")).toContainText("Kalibrasyon hazır");
  await shot(page, "gercek_kare_1_kalibrasyon.png");
  // ceza sahası genişliği: kalibrasyonda KULLANILMAYAN iki ön köşe (P1-P2)
  await pickTool(page, "dist");
  await dragImg(page, PT["l:pf-d"], PT["l:pf-u"]);
  const wA = await lastDist(page);
  await dragImg(page, PT.postN, PT.postF);
  const goalA = await lastDist(page);
  console.log(`GERÇEK KARE (4 nokta: kale alanı): ceza sahası genişliği = ${wA.toFixed(2)} m (gerçek 40,32; hata %${(((wA - 40.32) / 40.32) * 100).toFixed(1)}), kale genişliği = ${goalA.toFixed(2)} m (gerçek 7,32; hata %${(((goalA - 7.32) / 7.32) * 100).toFixed(1)})`);
  // 6 nokta: ceza sahası ön köşeleri de kalibrasyona girer; hata ölçülür
  await pickTool(page, "calib");
  for (const id of ["l:pf-d", "l:pf-u"]) { await page.selectOption("#calPoint", id); await clickImg(page, PT[id]); }
  const rm = await page.evaluate(() => { const k = (window as any).__tac.state.calib.keys[0]; return { rmse: k.rmse as number, rmseM: k.rmseM as number, n: k.pts.length as number }; }); // eslint-disable-line @typescript-eslint/no-explicit-any
  console.log(`GERÇEK KARE (6 nokta): yeniden projeksiyon RMS ${rm.rmse.toFixed(2)} px, sahada ${(rm.rmseM * 100).toFixed(0)} cm`);
  await pickTool(page, "dist"); await dragImg(page, PT["l:pf-d"], PT["l:pf-u"]);
  const wB = await lastDist(page);
  await dragImg(page, PT.postN, PT.postF); const goalB = await lastDist(page);
  console.log(`GERÇEK KARE (6 nokta): ceza sahası genişliği = ${wB.toFixed(2)} m (hata %${(((wB - 40.32) / 40.32) * 100).toFixed(1)}), kale genişliği = ${goalB.toFixed(2)} m (hata %${(((goalB - 7.32) / 7.32) * 100).toFixed(1)})`);
  // perspektif doğru çizimler: halka (r = 1,6 m), ızgara, alan ölçümü, büyüteç
  await pickTool(page, "select");
  await page.keyboard.press("q");
  await pickTool(page, "ring"); await clickImg(page, [300, 400]); await clickImg(page, [700, 250]);
  await pickTool(page, "marea");
  for (const p of [PT["l:pf-d"], PT["l:pf-u"], [380, 120] as Pt, [40, 205] as Pt]) await clickImg(page, p);
  await page.keyboard.press("Enter");
  await pickTool(page, "lens"); await clickImg(page, PT["l:sf-u"]);
  await pickTool(page, "select");
  await shot(page, "gercek_kare_2_olcum_izgara_halka.png");
  expect(rm.n).toBe(6);
  expect(Math.abs(wA - 40.32) / 40.32).toBeLessThan(0.15);
  expect(Math.abs(wB - 40.32) / 40.32).toBeLessThan(0.05);
  expect(errors).toEqual([]);
});
