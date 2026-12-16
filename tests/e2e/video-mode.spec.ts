import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { canvasPoint, clickOnCanvas, coneVisible, dragOnCanvas, layerNames, loadVideo, openApp, pickTool, previewActiveStop, seekFraction } from "./helpers";

const FOOT: [number, number] = [0.40, 0.62], LOOK: [number, number] = [0.80, 0.50];

async function buildStop(page: import("@playwright/test").Page, withVision = true) {
  await seekFraction(page, 0.4);                         // ~1.6 sn
  await pickTool(page, "ring"); await clickOnCanvas(page, FOOT);
  await pickTool(page, "label"); await clickOnCanvas(page, FOOT); await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
  if (withVision) { await pickTool(page, "vision"); await dragOnCanvas(page, FOOT, LOOK); await page.keyboard.press("Escape"); }
}

test("video: durak oluşur; halka, etiket ve görüş katmanları var", async ({ page }) => {
  const errors = await openApp(page); await loadVideo(page);
  await buildStop(page);
  await expect(page.locator("#vStopCount")).toHaveText("1 durak");
  expect(await layerNames(page)).toEqual(["Görüş · koni", "Etiket: Oyuncu", "Halka · Takım A"]);
  expect(errors).toEqual([]);
});

test("video: durak önizlemesinde görüş konisi görünür (regresyon)", async ({ page }) => {
  await openApp(page); await loadVideo(page);
  await buildStop(page, false);
  await previewActiveStop(page, 3500);
  const baseline = await coneVisible(page);               // yalnızca halka + etiket
  await page.waitForTimeout(2500);                        // önizleme biter, durak yeniden açılır
  await pickTool(page, "vision"); await dragOnCanvas(page, FOOT, LOOK); await page.keyboard.press("Escape");
  await previewActiveStop(page, 3500);
  const withCone = await coneVisible(page);
  expect(withCone).toBeGreaterThan(baseline + 800);
});

test("video: durağa sonradan ve çözülmüş durak listesiyle eklenen görüş de önizlemede çıkar (silme/geri al sonrası)", async ({ page }) => {
  await openApp(page); await loadVideo(page);
  await buildStop(page);
  await page.keyboard.press("Control+z"); await page.keyboard.press("Control+y");     // dizi yeniden oluşur
  await previewActiveStop(page, 3500);
  expect(await coneVisible(page)).toBeGreaterThan(800);
});

test("video: oynatma durakta donar, çizimler gelir ve video devam eder", async ({ page }) => {
  await openApp(page); await loadVideo(page);
  await buildStop(page);
  const tr = (await page.locator("#vTrack").boundingBox())!;
  await page.mouse.click(tr.x + 2, tr.y + tr.height / 2); await page.waitForTimeout(300);
  await page.click("#vPlay");
  await expect(page.locator("#vTime")).toContainText("00:01.6", { timeout: 8000 });
  await page.waitForTimeout(3200);
  expect(await coneVisible(page)).toBeGreaterThan(800);
  await page.waitForTimeout(4000);                                      // hold bitti: oynamaya devam
  const t = await page.textContent("#vTime");
  expect(t).not.toContain("00:01.6 /");
});

test("video: MP4 dışa aktarma — çıktı videosunda donma karelerinde görüş konisi var", async ({ page }) => {
  await openApp(page); await loadVideo(page);
  await buildStop(page);
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 90_000 }), page.evaluate(() => (document.getElementById("vExport") as HTMLElement).click())]);
  const file = (await dl.path())!;
  expect(dl.suggestedFilename()).toMatch(/_analiz\.(mp4|webm)$/);
  expect(fs.statSync(file).size).toBeGreaterThan(20_000);
  // çıktıyı tarayıcıda çöz: donma anındaki (kaynak 1.6 sn + 3.8 sn) karede koni olmalı
  const b64 = fs.readFileSync(file).toString("base64");
  const res = await page.evaluate(async (data) => {
    const bin = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const v = document.createElement("video"); v.muted = true; v.src = URL.createObjectURL(new Blob([bin], { type: "video/mp4" }));
    await new Promise<void>((r, j) => { v.onloadedmetadata = () => r(); v.onerror = () => j(new Error("çözülemedi")); });
    const count = async (t: number) => {
      await new Promise<void>((r) => { v.onseeked = () => r(); v.currentTime = t; });
      const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight; const g = c.getContext("2d")!; g.drawImage(v, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 110 && d[i + 1] > 110 && d[i + 2] < 80 && Math.abs(d[i] - d[i + 1]) < 45) n++;
      return n;
    };
    return { dur: v.duration, before: await count(0.5), frozen: await count(1.6 + 3.8) };
  }, b64);
  expect(res.dur).toBeGreaterThan(8.5);               // 4 sn video + 5 sn donma
  expect(res.frozen).toBeGreaterThan(res.before + 300);
});
