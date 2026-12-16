import { test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { applyH, fitHomography, type Pt } from "../../src/core/homography";
import { templatePoints } from "../../src/core/pitch";
import { canvasPoint, loadVideo, openApp, pickTool } from "./helpers";

// Sürüm ekran görüntüleri (TAC_SHOTS=klasör ile çalışır; aksi halde atlanır): gerçek maç karesinde kalibrasyon, ölçüm, ızgara, büyüteç; videoda kalibrasyon anahtarları.
const SHOTS = process.env.TAC_SHOTS || "";
const FRAME = path.resolve(process.cwd(), "tests/fixtures/mac-karesi.png");
const PT: Record<string, Pt> = { "l:sg-d": [10, 187.5], "l:sf-d": [118.5, 202], "l:sf-u": [345, 122], "l:sg-u": [259, 111.25], "l:pf-d": [176, 313], "l:pf-u": [628, 103.5], postN: [93, 160.75], postF: [193.75, 130] };
test.skip(!SHOTS, "TAC_SHOTS verilmedi");

const toPage = (page: Page, p: Pt) => canvasPoint(page, p[0] / 1024, p[1] / 576);
async function clickImg(page: Page, p: Pt) { const q = await toPage(page, p); await page.mouse.click(q.x, q.y); }
async function dragImg(page: Page, a: Pt, b: Pt) { const p = await toPage(page, a), q = await toPage(page, b); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(q.x, q.y, { steps: 8 }); await page.mouse.up(); }

for (const [w, h] of [[1920, 1080], [1280, 720]] as const) {
  test(`ekran görüntüleri ${w}x${h}`, async ({ page }) => {
    test.setTimeout(120_000);
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.setViewportSize({ width: w, height: h });
    const errors = await openApp(page);
    await page.setInputFiles("#file", FRAME);
    await page.waitForFunction(() => (document.getElementById("cv") as HTMLCanvasElement).width === 1024 && !(window as any).__tac.state.isSample); // eslint-disable-line @typescript-eslint/no-explicit-any
    await page.waitForTimeout(300);
    const shot = (n: string) => page.screenshot({ path: path.join(SHOTS, `${w}x${h}_${n}.png`) });
    await pickTool(page, "calib");
    for (const id of ["l:sg-d", "l:sg-u", "l:sf-d", "l:sf-u", "l:pf-d", "l:pf-u"]) { await page.selectOption("#calPoint", id); await clickImg(page, PT[id]); }
    await page.selectOption("#calPoint", "l:post-d"); await page.waitForTimeout(150);
    await shot("1_kalibrasyon");
    await page.keyboard.press("Escape"); await pickTool(page, "dist");
    await dragImg(page, PT["l:pf-d"], PT["l:pf-u"]); await dragImg(page, PT.postN, PT.postF);
    await pickTool(page, "ring"); await clickImg(page, [300, 400]); await clickImg(page, [700, 250]);
    await pickTool(page, "lens"); await clickImg(page, [560, 150]);
    await pickTool(page, "select"); await page.mouse.click(2, 2); await page.keyboard.press("Escape"); await page.waitForTimeout(150);
    await shot("2_olcum_halka_buyutec");
    await page.keyboard.press("q"); await page.waitForTimeout(200);
    await shot("3_izgara_18_bolge");
    await page.locator("#props label.tog", { hasText: "5 koridor" }).locator("input").check();
    await page.locator("#props label.tog", { hasText: "Üçte bir" }).locator("input").check();
    await page.locator("#props label.tog", { hasText: "18 bölge" }).locator("input").uncheck();
    await page.waitForTimeout(200);
    await shot("4_izgara_koridor_ucte_bir");
    // video: iki kalibrasyon karesi ve zaman çizelgesi işaretleri
    await openApp(page); await loadVideo(page);
    const corners: Pt[] = [[0, 0], [105, 0], [105, 68], [0, 68]], tpl = new Map(templatePoints(105, 68).map((t) => [t.id, t.pit]));
    const H0 = fitHomography(corners, [[120, 100], [520, 98], [630, 345], [10, 335]])!, H1 = fitHomography(corners, [[60, 90], [620, 86], [790, 360], [-170, 345]])!;
    const ids = ["l:pf-u", "l:pf-d", "l:sf-u", "l:sf-d", "m:c"];
    await page.evaluate(({ k0, k1 }) => { const t = (window as any).__tac; t.geo.commitKey(0, k0); t.geo.commitKey(3.2, k1); }, // eslint-disable-line @typescript-eslint/no-explicit-any
      { k0: ids.map((id) => ({ id, pit: tpl.get(id), img: applyH(H0, tpl.get(id)!) })), k1: ids.map((id) => ({ id, pit: tpl.get(id), img: applyH(H1, tpl.get(id)!) })) });
    await page.keyboard.press("r"); await pickTool(page, "ring");
    const cp = await canvasPoint(page, 0.5, 0.7); await page.mouse.click(cp.x, cp.y);
    await pickTool(page, "calib"); await page.waitForTimeout(250);
    await shot("5_video_kalibrasyon_anahtarlari");
    void errors;
  });
}
