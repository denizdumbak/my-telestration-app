import { expect, type Page } from "@playwright/test";
import path from "node:path";

export const FIXTURE = path.resolve(process.cwd(), "tests/fixtures/pitch.mp4");

export async function openApp(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.locator("#cv")).toBeVisible();
  return errors;
}
/** Soldaki araç çubuğu kapalı olabilir; düğmeye doğrudan tıklarız. */
export const pickTool = (page: Page, tool: string) => page.evaluate((t) => (document.querySelector(`#tools button[data-tool=${t}]`) as HTMLElement).click(), tool);
export async function canvasPoint(page: Page, fx: number, fy: number) {
  const b = (await page.locator("#cv").boundingBox())!;
  return { x: b.x + b.width * fx, y: b.y + b.height * fy };
}
export async function dragOnCanvas(page: Page, a: [number, number], c: [number, number]) {
  const p = await canvasPoint(page, ...a), q = await canvasPoint(page, ...c);
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(q.x, q.y, { steps: 8 }); await page.mouse.up();
}
export async function clickOnCanvas(page: Page, f: [number, number]) {
  const p = await canvasPoint(page, ...f); await page.mouse.click(p.x, p.y);
}
export const layerNames = (page: Page) => page.evaluate(() => [...document.querySelectorAll("#layers li")].map((l) => l.textContent || ""));

export async function loadVideo(page: Page) {
  await page.setInputFiles("#file", FIXTURE);
  await page.waitForFunction(() => document.body.classList.contains("vmode"), null, { timeout: 15_000 });
  await page.waitForTimeout(400);
}
export async function seekFraction(page: Page, f: number) {
  const tr = (await page.locator("#vTrack").boundingBox())!;
  await page.mouse.click(tr.x + tr.width * f, tr.y + tr.height / 2); await page.waitForTimeout(400);
}
/** Tuvaldaki "görüş konisi" renginde (olive/sarı) piksellerin sayısı. */
export const coneVisible = (page: Page) => page.evaluate(() => {
  const c = document.getElementById("cv") as HTMLCanvasElement, d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 110 && d[i + 1] > 110 && d[i + 2] < 80 && Math.abs(d[i] - d[i + 1]) < 45) n++;
  return n;
});
export async function previewActiveStop(page: Page, waitMs: number) {
  await page.evaluate(() => { (document.getElementById("dockRight") as HTMLElement).dataset.open = "true"; });
  await page.evaluate(() => ([...document.querySelectorAll("button")].find((b) => b.textContent === "Durağı önizle") as HTMLElement).click());
  await page.waitForTimeout(waitMs);
}

// ---- Faz 1b: aralık çizimleri ve anahtar kareler ----
export const setKind = (page: Page, kind: "stop" | "range") => page.evaluate((k) => (document.querySelector(`#drawKind [data-kind=${k}]`) as HTMLElement).click(), kind);
interface RangeInfo { id: number; type: string; x: number; y: number; t0: number; t1: number; kf?: { t: number; v: number[] }[] }
export const rangeObjs = (page: Page) => page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __tac: { state: { rangeObjs: unknown[] } } }).__tac.state.rangeObjs)) as RangeInfo[]);
export const videoTime = (page: Page) => page.evaluate(() => (window as unknown as { __tac: { video: HTMLVideoElement } }).__tac.video.currentTime);
/** Tuvaldaki halka rengi (Takım A sarısı, kenar çizgisi) pikselleri: sayı ve ağırlık merkezi. */
export const ringPixels = (page: Page) => page.evaluate(() => {
  const c = document.getElementById("cv") as HTMLCanvasElement, d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  let n = 0, sx = 0, sy = 0;
  for (let i = 0, j = 0; i < d.length; i += 4, j++) if (d[i] > 200 && d[i + 1] > 170 && d[i + 2] < 80) { n++; sx += j % c.width; sy += Math.floor(j / c.width); }
  return { n, cx: n ? sx / n : -1, cy: n ? sy / n : -1 };
});
