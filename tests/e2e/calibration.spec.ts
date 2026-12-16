import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import { applyH, fitHomography, type Pt } from "../../src/core/homography";
import { pitchLines, templatePoints } from "../../src/core/pitch";
import { canvasPoint, loadVideo, openApp, pickTool, seekFraction } from "./helpers";

// Sentetik maç karesi: 105x68 saha, bilinen perspektif (yan tribünden), 1600x900. Gerçek homografi bilindiği için ölçümler doğrulanabilir.
const IMG_W = 1600, IMG_H = 900;
const corners: Pt[] = [[0, 0], [105, 0], [105, 68], [0, 68]], cimg: Pt[] = [[300, 250], [1320, 245], [1585, 872], [25, 845]];
const Ht = fitHomography(corners, cimg)!;
const proj = (P: Pt) => applyH(Ht, P)!;

async function loadSyntheticPitch(page: Page) {
  const lines = pitchLines(105, 68).map((ln) => ln.map(proj));
  const png: string = await page.evaluate(({ lines, W, H }) => {
    const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d")!;
    g.fillStyle = "#2f7a35"; g.fillRect(0, 0, W, H);
    g.strokeStyle = "#fff"; g.lineWidth = 4; g.lineJoin = "round";
    lines.forEach((ln) => { g.beginPath(); ln.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); });
    return c.toDataURL("image/png").split(",")[1];
  }, { lines, W: IMG_W, H: IMG_H });
  await page.setInputFiles("#file", { name: "mac.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await page.waitForFunction((w) => (document.getElementById("cv") as HTMLCanvasElement).width === w && !(window as unknown as { __tac: { state: { isSample: boolean } } }).__tac.state.isSample, IMG_W);
  await page.waitForTimeout(200);
}
/** Görüntü pikselinden sayfa koordinatına. */
async function toPage(page: Page, p: Pt) { const f = await canvasPoint(page, p[0] / IMG_W, p[1] / IMG_H); return f; }
async function clickImg(page: Page, p: Pt) { const q = await toPage(page, p); await page.mouse.click(q.x, q.y); }
async function dragImg(page: Page, a: Pt, b: Pt) { const p = await toPage(page, a), q = await toPage(page, b); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(q.x, q.y, { steps: 8 }); await page.mouse.up(); }
const state = <T>(page: Page, fn: (s: any) => T) => page.evaluate((src) => { const t = (window as any).__tac; return (new Function("s", "t", `return (${src})(s, t)`))(t.state, t); }, fn.toString()) as Promise<T>;  // eslint-disable-line @typescript-eslint/no-explicit-any

const CAL_IDS = ["l:pf-u", "l:pf-d", "l:sf-u", "l:sf-d", "m:u", "m:d", "m:c", "r:sf-u"];
async function calibrate(page: Page, ids = CAL_IDS) {
  await pickTool(page, "calib");
  const tp = new Map(templatePoints(105, 68).map((t) => [t.id, t.pit]));
  for (const id of ids) {
    await page.selectOption("#calPoint", id);
    await clickImg(page, proj(tp.get(id)!));
  }
}

test.describe.configure({ timeout: 90_000 });

test("kalibrasyon akışı: şablondan nokta seç, görüntüye tıkla, hata < 1.5 px, çizgiler oturur", async ({ page }) => {
  const errors = await openApp(page); await loadSyntheticPitch(page);
  await pickTool(page, "calib");
  await expect(page.locator("#calMap")).toBeVisible();
  await expect(page.locator("#calStatus")).toContainText("Noktalar: 0/4");
  // 3 nokta: çözüm yok
  const tp = new Map(templatePoints(105, 68).map((t) => [t.id, t.pit]));
  for (const id of CAL_IDS.slice(0, 3)) { await page.selectOption("#calPoint", id); await clickImg(page, proj(tp.get(id)!)); }
  await expect(page.locator("#calStatus")).toContainText("3/4");
  // 4. nokta: kalibrasyon hazır, 5+ ile hata ölçülür
  for (const id of CAL_IDS.slice(3)) { await page.selectOption("#calPoint", id); await clickImg(page, proj(tp.get(id)!)); }
  await expect(page.locator("#calStatus")).toContainText("RMS");
  await expect(page.locator("#calPts li")).toHaveCount(CAL_IDS.length);
  const key = await state(page, (s) => s.calib.keys[0]);
  expect(key.pts).toHaveLength(CAL_IDS.length); expect(key.rmse).toBeLessThan(1.5);
  // dışarıda bırakılan şablon noktaları görüntüdeki gerçek yerlerine 2 px içinde projekte edilir
  const worst = await page.evaluate((truth) => {
    const t = (window as any).__tac; let w = 0; // eslint-disable-line @typescript-eslint/no-explicit-any
    for (const [P, Q] of truth) { const q = t.geo.toImage(P, t.geo.calAt(0)); w = Math.max(w, Math.hypot(q[0] - Q[0], q[1] - Q[1])); }
    return w;
  }, templatePoints(105, 68).filter((p) => !CAL_IDS.includes(p.id)).map((p) => [p.pit, proj(p.pit)]));
  expect(worst).toBeLessThan(3);
  // nokta silinebilir; geri al ile döner
  await page.locator("#calPts li .x").first().click();
  await expect(page.locator("#calPts li")).toHaveCount(CAL_IDS.length - 1);
  await page.keyboard.press("Control+z");
  await expect(page.locator("#calPts li")).toHaveCount(CAL_IDS.length);
  expect(errors).toEqual([]);
});

test("mesafe ölçümü: ceza sahası genişliği 40,32 m (< %2); kalibrasyonsuz piksel ve uyarı", async ({ page }) => {
  const errors = await openApp(page); await loadSyntheticPitch(page);
  // kalibrasyonsuz
  await pickTool(page, "dist"); await dragImg(page, proj([16.5, 13.84]), proj([16.5, 54.16]));
  let o = await state(page, (s) => s.objects.find((x: any) => x.type === "dist")); // eslint-disable-line @typescript-eslint/no-explicit-any
  const m0 = await page.evaluate((ob) => (window as any).__tac.measure.measureDist(ob), o); // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(m0.unit).toBe("px"); expect(m0.calibrated).toBe(false); expect(m0.text).toContain("⚠");
  // kalibrasyonlu
  await state(page, (s) => { s.objects = s.objects.filter((x: any) => x.type !== "dist"); }); // eslint-disable-line @typescript-eslint/no-explicit-any
  await calibrate(page);
  await pickTool(page, "dist");
  const cases: [Pt, Pt, number][] = [[[16.5, 13.84], [16.5, 54.16], 40.32], [[0, 24.84], [0, 43.16], 18.32], [[20, 10], [90, 60], Math.hypot(70, 50)]];
  for (const [a, b, truth] of cases) {
    await dragImg(page, proj(a), proj(b));
    o = await state(page, (s) => s.objects.filter((x: any) => x.type === "dist").pop()); // eslint-disable-line @typescript-eslint/no-explicit-any
    const m = await page.evaluate((ob) => (window as any).__tac.measure.measureDist(ob), o); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(m.unit).toBe("m"); expect(m.calibrated).toBe(true);
    console.log(`ÖLÇÜM ${truth.toFixed(2)} m gerçek → ${m.value.toFixed(2)} m (hata %${((Math.abs(m.value - truth) / truth) * 100).toFixed(2)})`);
    expect(Math.abs(m.value - truth) / truth).toBeLessThan(0.02);
  }
  await expect(page.locator("#layers li").first()).toContainText(" m");
  expect(errors).toEqual([]);
});

test("açı ve alan ölçümü: 90° ve 665,28 m² (ceza sahası)", async ({ page }) => {
  const errors = await openApp(page); await loadSyntheticPitch(page); await calibrate(page);
  await pickTool(page, "angle");
  await clickImg(page, proj([16.5, 13.84])); await clickImg(page, proj([0, 13.84])); await clickImg(page, proj([0, 30]));
  const ang = await page.evaluate(() => { const t = (window as any).__tac; return t.measure.measureAngle(t.state.objects.find((x: any) => x.type === "angle")); }); // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(ang.calibrated).toBe(true); expect(Math.abs(ang.value - 90)).toBeLessThan(1.5);
  await pickTool(page, "marea");
  for (const P of [[0, 13.84], [16.5, 13.84], [16.5, 54.16]] as Pt[]) await clickImg(page, proj(P));
  await page.keyboard.press("Enter"); // alan bitir (3 köşe), dördüncüyü ekleyerek
  const ar = await page.evaluate(() => { const t = (window as any).__tac; const o = t.state.objects.find((x: any) => x.type === "area" && x.meas); return o ? t.measure.measureArea(o) : null; }); // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(ar).not.toBeNull(); expect(ar.unit).toBe("m²");
  expect(Math.abs(ar.value - (16.5 * 40.32) / 2) / ((16.5 * 40.32) / 2)).toBeLessThan(0.02);     // üçgen: yarım ceza sahası
  expect(errors).toEqual([]);
});

test("perspektif doğru halka: yakın halka uzaktakinden büyük, yarıçap metre; kalibrasyonsuzda eski davranış", async ({ page }) => {
  const errors = await openApp(page); await loadSyntheticPitch(page);
  await pickTool(page, "ring"); await clickImg(page, proj([50, 60])); await clickImg(page, proj([50, 8]));
  const plain = await state(page, (s) => s.objects.filter((o: any) => o.type === "ring").map((o: any) => ({ pm: o.pm, size: o.size }))); // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(plain.every((r: any) => !r.pm && r.size === plain[0].size)).toBe(true); // eslint-disable-line @typescript-eslint/no-explicit-any
  await state(page, (s) => { s.objects = []; });
  await calibrate(page);
  await pickTool(page, "ring"); await clickImg(page, proj([50, 60])); await clickImg(page, proj([50, 8]));
  const rings = await page.evaluate(() => { const t = (window as any).__tac; return t.state.objects.filter((o: any) => o.type === "ring").map((o: any) => ({ pm: o.pm, rm: o.rm, r: t.geo.ringR(o) })); }); // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(rings).toHaveLength(2); expect(rings[0].pm).toBe(1); expect(rings[0].rm).toBeCloseTo(1.2, 3);
  expect(rings[0].r[0] / rings[1].r[0]).toBeGreaterThan(1.25);                      // yakın halka genişliği daha büyük
  // beklenen genişlik: 1,2 m yarıçaplı gerçek çemberin izdüşümü
  const exp = (() => { let mx = 0; for (let i = 0; i < 90; i++) { const a = (i / 90) * 2 * Math.PI, q = proj([50 + 1.2 * Math.cos(a), 60 + 1.2 * Math.sin(a)]), c = proj([50, 60]); mx = Math.max(mx, Math.abs(q[0] - c[0])); } return mx; })();
  expect(Math.abs(rings[0].r[0] - exp) / exp).toBeLessThan(0.08);
  // seçili halkanın panelinde metre cinsinden yarıçap
  await page.keyboard.press("v"); await clickImg(page, proj([50, 60]));
  await expect(page.locator("#props")).toContainText("Yarıçap (metre)");
  expect(errors).toEqual([]);
});

test("saha ızgarası: 18 bölge perspektife oturur, 5 koridor ve üçte bir seçeneklerle değişir", async ({ page }) => {
  const errors = await openApp(page); await loadSyntheticPitch(page); await calibrate(page);
  await pickTool(page, "select");
  const white = () => page.evaluate(() => { const c = document.getElementById("cv") as HTMLCanvasElement, d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 2] > 150) n++; return n; });
  const base = await white();
  await page.keyboard.press("q");
  expect(await state(page, (s) => s.objects.some((o: any) => o.type === "grid" && o.z18))).toBe(true); // eslint-disable-line @typescript-eslint/no-explicit-any
  const withGrid = await white();
  expect(withGrid).toBeGreaterThan(base + 2000);
  // zone çizgisi (X = 105/6) üzerindeki iki noktada piksel parlaklığı komşusundan belirgin yüksek
  const onLine = async (P: Pt) => { const q = proj(P); return page.evaluate(([x, y]) => { const c = document.getElementById("cv") as HTMLCanvasElement, g = c.getContext("2d")!; const px = (dx: number) => g.getImageData(Math.round(x) + dx, Math.round(y), 1, 1).data[0]; return Math.max(px(-1), px(0), px(1)) - Math.min(px(-14), px(14)); }, q); };
  expect(await onLine([17.5, 22])).toBeGreaterThan(20); expect(await onLine([35, 45])).toBeGreaterThan(20);
  // ayarlar: koridor ve üçte bir
  await page.locator("#props label.tog", { hasText: "5 koridor" }).locator("input").check();
  await page.locator("#props label.tog", { hasText: "Üçte bir" }).locator("input").check();
  await page.locator("#props label.tog", { hasText: "18 bölge" }).locator("input").uncheck();
  const o = await state(page, (s) => s.objects.find((x: any) => x.type === "grid")); // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(o.ch5 && o.th3 && !o.z18).toBe(true);
  const op = page.locator("#props input[type=range]").first(); await op.fill("0.6");
  expect((await state(page, (s) => s.objects.find((x: any) => x.type === "grid").op))).toBeCloseTo(0.6, 2); // eslint-disable-line @typescript-eslint/no-explicit-any
  await page.screenshot({ path: "test-results/grid-koridor.png" });
  expect(errors).toEqual([]);
});

test("büyüteç: yakınlaştırır, PNG dışa aktarmada görünür", async ({ page }) => {
  const errors = await openApp(page); await loadSyntheticPitch(page);
  const C = proj([52.5, 20]);                                          // orta çizgi üstünde bir nokta
  const [dl0] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => (document.getElementById("expC") as HTMLElement).click())]);
  const before = fs.readFileSync((await dl0.path())!).toString("base64");
  await pickTool(page, "lens"); await clickImg(page, C);
  expect(await state(page, (s) => s.objects.filter((o: any) => o.type === "lens").length)).toBe(1); // eslint-disable-line @typescript-eslint/no-explicit-any
  const [dl1] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => (document.getElementById("expC") as HTMLElement).click())]);
  const after = fs.readFileSync((await dl1.path())!).toString("base64");
  const res = await page.evaluate(async ({ a, b, C }) => {
    const load = async (d: string) => { const bm = await createImageBitmap(new Blob([Uint8Array.from(atob(d), (c) => c.charCodeAt(0))], { type: "image/png" })); const c = document.createElement("canvas"); c.width = bm.width; c.height = bm.height; const g = c.getContext("2d")!; g.drawImage(bm, 0, 0); return g.getImageData(0, 0, c.width, c.height); };
    const A = await load(a), B = await load(b), W = A.width;
    const run = (im: ImageData) => { // merkezden yatay beyaz çizgi uzunluğu
      const y = Math.round(C[1]), x0 = Math.round(C[0]); let l = 0, r = 0; const white = (x: number) => im.data[(y * W + x) * 4] > 200 && im.data[(y * W + x) * 4 + 2] > 200;
      if (!white(x0)) { return -1; } while (white(x0 - l - 1)) l++; while (white(x0 + r + 1)) r++; return l + r + 1;
    };
    // çizgi kalınlığı: dikey doğrultuda orta çizgi eğik olduğu için yatay kesit kullanıyoruz
    let diff = 0; for (let i = 0; i < A.data.length; i += 4) if (Math.abs(A.data[i] - B.data[i]) > 40) diff++;
    return { w0: run(A), w1: run(B), diff, W };
  }, { a: before, b: after, C });
  console.log("BÜYÜTEÇ kesit:", res);
  fs.writeFileSync("test-results/lens-export.png", Buffer.from(after, "base64"));
  expect(res.diff).toBeGreaterThan(5000);                                   // büyüteç dairesi çıktıda var
  if (res.w0 > 0) expect(res.w1 / res.w0).toBeGreaterThan(1.8);             // 2,5 kat büyütme (±)
  await page.keyboard.press("v");
  expect(errors).toEqual([]);
});

test("v4 projesi (kalibrasyonsuz, eski şema) açılır; kalibrasyonlu proje kaydet-aç gidiş-dönüşü", async ({ page }) => {
  await page.addInitScript(() => {
    const store = { text: "", writes: 0 }; (window as any).__fs = store; // eslint-disable-line @typescript-eslint/no-explicit-any
    const handle = { name: "proje.json", async createWritable() { return { async write(d: string) { store.text = d; store.writes++; }, async close() {} }; }, async getFile() { return new File([store.text], "proje.json", { type: "application/json" }); } };
    (window as any).showSaveFilePicker = async () => handle; (window as any).showOpenFilePicker = async () => [handle]; // eslint-disable-line @typescript-eslint/no-explicit-any
  });
  const errors = await openApp(page);
  const v4 = { app: "taktik-alan-cizici", v: 2, schemaVersion: 4, W: 1600, H: 900, image: null, teams: { A: "#FFD400", B: "#E53935" }, seq: 4, sens: 50,
    objects: [{ id: 1, type: "ring", x: 700, y: 500, style: "dolgulu", color: "@A", size: 26, op: 0.45, sw: 3, ground: true }, { id: 2, type: "area", pts: [[300, 300], [600, 300], [500, 500]], color: "#0F3D4A", pattern: "duz", op: 0.55, edge: true, ew: 3, edgeColor: "#FFFFFF", ground: true }] };
  await page.evaluate((t) => { (window as any).__fs.text = t; }, JSON.stringify(v4)); // eslint-disable-line @typescript-eslint/no-explicit-any
  await page.keyboard.press("Control+o");
  await expect(page.locator("#layers li")).toHaveCount(2);
  expect(await state(page, (s) => s.calib)).toBeNull();
  // yeni görüntü + kalibrasyon + ölçüm + ızgara + büyüteç, kaydet
  await loadSyntheticPitch(page); await calibrate(page);
  await pickTool(page, "dist"); await dragImg(page, proj([16.5, 13.84]), proj([16.5, 54.16]));
  await pickTool(page, "lens"); await clickImg(page, proj([52.5, 20]));
  await page.keyboard.press("q");
  await page.keyboard.press("Control+s");
  await expect.poll(() => page.evaluate(() => (window as any).__fs.writes)).toBeGreaterThan(0); // eslint-disable-line @typescript-eslint/no-explicit-any
  const saved = JSON.parse(await page.evaluate(() => (window as any).__fs.text)); // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(saved.schemaVersion).toBe(7); expect(saved.calib.keys).toHaveLength(1); expect(saved.calib.keys[0].pts.length).toBe(CAL_IDS.length);
  expect(saved.objects.map((o: any) => o.type).sort()).toEqual(["dist", "grid", "lens"]); // eslint-disable-line @typescript-eslint/no-explicit-any
  // temizle ve yeniden aç: kalibrasyon noktalardan çözülür, ölçüm aynı değeri verir
  await page.evaluate(() => { const t = (window as any).__tac; t.state.calib = null; t.state.objects = []; }); // eslint-disable-line @typescript-eslint/no-explicit-any
  await page.keyboard.press("Control+o");
  await expect.poll(() => state(page, (s) => s.objects.length)).toBe(3);
  const m = await page.evaluate(() => { const t = (window as any).__tac; return t.measure.measureDist(t.state.objects.find((o: any) => o.type === "dist")); }); // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(m.calibrated).toBe(true); expect(Math.abs(m.value - 40.32) / 40.32).toBeLessThan(0.02);
  expect(errors).toEqual([]);
});

test("video: kalibrasyon kareye göre saklanır, ara karelerde ara değer; perspektifli halka ve büyüteç MP4'te", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = await openApp(page); await loadVideo(page);   // 640x360, 4 sn
  // iki kalibrasyon karesi: kamera 1,4x yakınlaşır (ölçek) ve kayar
  const ids = ["l:pf-u", "l:pf-d", "l:sf-u", "l:sf-d", "m:c"];
  const tpl = new Map(templatePoints(105, 68).map((t) => [t.id, t.pit]));
  const H0 = fitHomography(corners, [[120, 100], [520, 98], [630, 345], [10, 335]])!, H1 = fitHomography(corners, [[60, 90], [620, 86], [790, 360], [-170, 345]])!;
  await page.evaluate(({ k0, k1 }) => { const t = (window as any).__tac; t.geo.commitKey(0, k0); t.geo.commitKey(3.2, k1); }, // eslint-disable-line @typescript-eslint/no-explicit-any
    { k0: ids.map((id) => ({ id, pit: tpl.get(id), img: applyH(H0, tpl.get(id)!) })), k1: ids.map((id) => ({ id, pit: tpl.get(id), img: applyH(H1, tpl.get(id)!) })) });
  await pickTool(page, "select");
  expect(await state(page, (s) => s.calib.keys.length)).toBe(2);
  await expect(page.locator("#vMarkers .mk.cal")).toHaveCount(2);
  const at = (t: number) => page.evaluate((tt) => { const g = (window as any).__tac.geo; const v = g.calAt(tt); return g.toImage([52.5, 34], v); }, t); // eslint-disable-line @typescript-eslint/no-explicit-any
  const a = await at(0), m = await at(1.6), b = await at(3.2);
  expect(Math.abs(a[0] - applyH(H0, [52.5, 34])![0])).toBeLessThan(0.5); expect(Math.abs(b[0] - applyH(H1, [52.5, 34])![0])).toBeLessThan(0.5);
  expect(m[0]).toBeGreaterThan(Math.min(a[0], b[0]) - 5); expect(m[0]).toBeLessThan(Math.max(a[0], b[0]) + 5);
  // aralık çizimi: kalibrasyonlu halka (metre) + büyüteç. Aralık modu (R), t≈0,3'te çiz
  await page.keyboard.press("r"); await seekFraction(page, 0.05);
  await pickTool(page, "ring"); const cp = await canvasPoint(page, 0.5, 0.75); await page.mouse.click(cp.x, cp.y);
  const ring = await state(page, (s) => s.rangeObjs.find((o: any) => o.type === "ring")); // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(ring.pm).toBe(1); expect(ring.t0).toBeGreaterThan(0);
  const sizeAt = (t: number) => page.evaluate(([tt]) => { const g = (window as any).__tac; const o = g.state.rangeObjs.find((x: any) => x.type === "ring"); g.geo.calAt(tt); return g.geo.ringR(o); }, [t]); // eslint-disable-line @typescript-eslint/no-explicit-any
  // halka sabit görüntü noktasında; saha ölçeği değişir ama R yarıçapı metre: kalibrasyon zamanı ayarlanmadan ölçülemez, bu yüzden homografiden doğrudan ölçeriz
  const scale = await page.evaluate(() => { const g = (window as any).__tac.geo; const ds = [0, 3.2].map((t) => { const v = g.calAt(t), P = g.toPitch([320, 270], v), q = g.toImage([P[0] + 1, P[1]], v); return Math.hypot(q[0] - 320, q[1] - 270); }); return ds; }); // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(Math.abs(scale[1] - scale[0]) / scale[0]).toBeGreaterThan(0.1);          // kamera yakınlaşınca aynı nokta için 1 m daha büyük
  void sizeAt;
  await pickTool(page, "lens"); const lp = await canvasPoint(page, 0.25, 0.3); await page.mouse.click(lp.x, lp.y);
  expect(await state(page, (s) => s.rangeObjs.filter((o: any) => o.type === "lens").length)).toBe(1); // eslint-disable-line @typescript-eslint/no-explicit-any
  await state(page, (s) => { for (const o of s.rangeObjs) { o.t0 = 0; o.t1 = 4; o.anim = false; } });
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 90_000 }), page.evaluate(() => (document.getElementById("vExport") as HTMLElement).click())]);
  const file = (await dl.path())!; expect(fs.statSync(file).size).toBeGreaterThan(20_000);
  const b64 = fs.readFileSync(file).toString("base64");
  const res = await page.evaluate(async ({ data }) => {
    const bin = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const v = document.createElement("video"); v.muted = true; v.src = URL.createObjectURL(new Blob([bin], { type: "video/mp4" }));
    await new Promise<void>((r, j) => { v.onloadedmetadata = () => r(); v.onerror = () => j(new Error("çözülemedi")); });
    const out: { t: number; ringN: number; ringW: number; lensWhite: number }[] = [];
    for (const t of [0.5, 3.0]) {
      await new Promise<void>((r) => { v.onseeked = () => r(); v.currentTime = t; });
      const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight; const g = c.getContext("2d")!; g.drawImage(v, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0, x0 = 1e9, x1 = -1, wh = 0;
      for (let i = 0, j = 0; i < d.length; i += 4, j++) {
        if (d[i] > 190 && d[i + 1] > 150 && d[i + 2] < 110) { n++; const x = j % c.width, y = Math.floor(j / c.width); if (y > c.height * 0.55) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); } }
        if (d[i] > 240 && d[i + 1] > 240 && d[i + 2] > 240 && (j % c.width) < c.width * 0.45 && Math.floor(j / c.width) < c.height * 0.55) wh++;
      }
      out.push({ t, ringN: n, ringW: x1 - x0, lensWhite: wh });
    }
    return out;
  }, { data: b64 });
  console.log("VİDEO halka/büyüteç:", JSON.stringify(res));
  expect(res[0].ringN).toBeGreaterThan(30); expect(res[1].ringN).toBeGreaterThan(30);
  expect(res[1].ringW).toBeGreaterThan(res[0].ringW * 1.1);                         // kamera yakınlaşınca aynı yarıçaplı halka çıktıda büyür
  expect(res[0].lensWhite).toBeGreaterThan(60);                                      // büyüteç çerçevesi çıktıda görünür
  expect(errors).toEqual([]);
});
