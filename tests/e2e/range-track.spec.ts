import { expect, test } from "@playwright/test";
import fs from "node:fs";
import { clickOnCanvas, dragOnCanvas, loadVideo, openApp, pickTool, rangeObjs, ringPixels, seekFraction, setKind, videoTime } from "./helpers";

const A: [number, number] = [0.3, 0.6], B: [number, number] = [0.7, 0.5];
const mid = (a: number, b: number, t: number, t0: number, t1: number) => a + ((b - a) * (t - t0)) / (t1 - t0);

async function placeRing(page: import("@playwright/test").Page, at: [number, number] = A, frac = 0.25) {
  await setKind(page, "range"); await seekFraction(page, frac);
  await pickTool(page, "ring"); await clickOnCanvas(page, at); await pickTool(page, "select");
}

test("aralık çizimi: kenar sürüklenerek aralık ayarlanır; oynarken aralıkta görünür, dışında görünmez", async ({ page }) => {
  const errors = await openApp(page); await loadVideo(page);
  await placeRing(page);                                                   // t ≈ 1.0 sn, durak OLUŞMAZ
  await expect(page.locator("#vStopCount")).toHaveText("");
  let [o] = await rangeObjs(page);
  expect(o.t0).toBeGreaterThan(0.9); expect(o.t0).toBeLessThan(1.1); expect(o.t1).toBeCloseTo(4, 1);
  // sağ kenarı 2.5 sn'ye sürükle
  const bar = (await page.locator(".tl-bar.range").first().boundingBox())!, laneW = bar.width / ((o.t1 - o.t0) / 4), laneL = bar.x - (o.t0 / 4) * laneW;
  const y = bar.y + bar.height / 2;
  await page.mouse.move(bar.x + bar.width - 5, y); await page.mouse.down(); await page.mouse.move(laneL + laneW * (2.5 / 4), y, { steps: 10 }); await page.mouse.up();
  [o] = await rangeObjs(page); expect(o.t1).toBeGreaterThan(2.4); expect(o.t1).toBeLessThan(2.6);
  // duraklatılmış karelerde: aralık öncesi yok, içinde var, sonrasında yok
  await seekFraction(page, 0.06); expect((await ringPixels(page)).n).toBeLessThan(15);
  await seekFraction(page, 0.375); const inside = await ringPixels(page); expect(inside.n).toBeGreaterThan(60);
  await seekFraction(page, 0.8); expect((await ringPixels(page)).n).toBeLessThan(15);
  // oynarken: sabit süre beklemek yerine, tuvaldeki karenin zamanı (__lastDrawT) ile pikselleri aynı görevde okuyup
  // her örneği KENDİ zamanına göre değerlendiririz. Yük altında oynatma yavaşlasa da sonuç değişmez.
  await seekFraction(page, 0.02); await page.click("#vPlay");
  const sample = () => page.evaluate(() => {
    const w = window as unknown as { __lastDrawT?: number }, c = document.getElementById("cv") as HTMLCanvasElement, d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] > 170 && d[i + 2] < 80) n++;
    return { t: w.__lastDrawT ?? -1, n };
  });
  let nIn = 0, nOut = 0; const deadline = Date.now() + 40_000;
  while ((nIn < 3 || nOut < 3) && Date.now() < deadline) {
    const s = await sample();
    if (s.t >= o.t0 + 0.7 && s.t <= o.t1 - 0.4) { expect(s.n, `t=${s.t} aralık içinde halka görünmeli`).toBeGreaterThan(60); nIn++; }
    else if (s.t > o.t1 + 0.4 || (s.t >= 0 && s.t < o.t0 - 0.1)) { expect(s.n, `t=${s.t} aralık dışında halka görünmemeli`).toBeLessThan(15); if (s.t > o.t1 + 0.4) nOut++; }   // giriş/çıkış animasyonu sırasındaki ara bölgeler değerlendirilmez
    if (s.t > 3.8) break;
    await page.waitForTimeout(30);
  }
  expect(nIn).toBeGreaterThanOrEqual(3); expect(nOut).toBeGreaterThanOrEqual(3);
  await page.click("#vPlay");
  expect(errors).toEqual([]);
});

test("anahtar kare: başka karede taşıyınca otomatik oluşur, ara karede konum interpolasyonla gelir, elmaslar sürüklenir ve silinir", async ({ page }) => {
  const errors = await openApp(page); await loadVideo(page);
  await placeRing(page);                                                   // 1.0 sn, konum A
  await seekFraction(page, 0.75);                                          // 3.0 sn
  await dragOnCanvas(page, A, B);                                          // ring B'ye taşınır → anahtarlar: 1.0 (A) ve 3.0 (B)
  let [o] = await rangeObjs(page);
  expect(o.kf).toHaveLength(2); expect(o.kf![0].t).toBeCloseTo(o.t0, 2); expect(o.kf![1].t).toBeGreaterThan(2.9); expect(o.kf![1].t).toBeLessThan(3.1);
  await expect(page.locator(".tl-lane .kf")).toHaveCount(2);
  const [k0, k1] = o.kf!;
  expect(Math.abs(k1.v[0] - k0.v[0])).toBeGreaterThan(100);
  // ara kare (2.0 sn): konum anahtarlar arasında, tuvaldeki halka da orada
  await seekFraction(page, 0.5);
  const t = await videoTime(page); [o] = await rangeObjs(page);
  expect(o.x).toBeCloseTo(mid(k0.v[0], k1.v[0], t, k0.t, k1.t), 0); expect(o.y).toBeCloseTo(mid(k0.v[1], k1.v[1], t, k0.t, k1.t), 0);
  const px = await ringPixels(page); expect(px.n).toBeGreaterThan(60);
  expect(Math.abs(px.cx - o.x)).toBeLessThan(4); expect(Math.abs(px.cy - o.y)).toBeLessThan(6);
  expect(Math.abs(o.x - k0.v[0])).toBeGreaterThan(40); expect(Math.abs(o.x - k1.v[0])).toBeGreaterThan(40);
  // 2.0 sn'de üçüncü bir anahtar: yukarı taşı → eğri 3 anahtardan geçer
  const cy = await page.evaluate(() => ((document.getElementById("cv") as HTMLCanvasElement).height));
  const midPt: [number, number] = [o.x / (await page.evaluate(() => (document.getElementById("cv") as HTMLCanvasElement).width)), o.y / cy];
  await dragOnCanvas(page, midPt, [midPt[0], midPt[1] - 0.2]);
  [o] = await rangeObjs(page); expect(o.kf).toHaveLength(3);
  await seekFraction(page, 0.625);                                         // 2.5 sn: üç anahtar arasında, düz çizgiden sapmış olmalı
  const t25 = await videoTime(page); [o] = await rangeObjs(page);
  const [q0, q1, q2] = o.kf!; const segLin = mid(q1.v[1], q2.v[1], t25, q1.t, q2.t);
  expect(o.y).toBeLessThan(Math.max(q1.v[1], q2.v[1]) + 1); expect(o.y).toBeGreaterThan(Math.min(q0.v[1], q1.v[1], q2.v[1]) - 60);
  expect(Math.abs(o.y - segLin)).toBeGreaterThan(0.2);                      // Catmull-Rom: doğrusaldan farklı
  // elmas sürükle: ortadaki anahtarı 2.0 → 1.5 sn
  const dm = (await page.locator(".tl-lane .kf").nth(1).boundingBox())!, lane = (await page.locator(".tl-lane .kf").nth(1).locator("xpath=..").boundingBox())!;
  await page.mouse.move(dm.x + dm.width / 2, dm.y + dm.height / 2); await page.mouse.down();
  await page.mouse.move(dm.x + dm.width / 2 - lane.width * (0.5 / 4), dm.y + dm.height / 2, { steps: 8 }); await page.mouse.up();
  [o] = await rangeObjs(page); expect(o.kf![1].t).toBeGreaterThan(1.4); expect(o.kf![1].t).toBeLessThan(1.6);
  // Del ile sil: seçili elmas gider, 2 anahtar kalır
  await page.keyboard.press("Delete");
  [o] = await rangeObjs(page); expect(o.kf).toHaveLength(2); await expect(page.locator(".tl-lane .kf")).toHaveCount(2);
  expect(errors).toEqual([]);
});

test("anahtar kare: halkaya bağlı etiket ve bağlantı çizgisi halkayı izler", async ({ page }) => {
  const errors = await openApp(page); await loadVideo(page);
  await setKind(page, "range"); await seekFraction(page, 0.25);
  await pickTool(page, "ring"); await clickOnCanvas(page, [0.3, 0.6]); await clickOnCanvas(page, [0.5, 0.7]);
  await pickTool(page, "label"); await clickOnCanvas(page, [0.3, 0.6]); await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
  await pickTool(page, "link"); await clickOnCanvas(page, [0.3, 0.6]); await clickOnCanvas(page, [0.5, 0.7]); await page.keyboard.press("Escape");
  await pickTool(page, "select");
  const all = await rangeObjs(page); expect(all.map((x) => x.type).sort()).toEqual(["label", "link", "ring", "ring"]);
  all.forEach((x) => { expect(x.t0).toBeCloseTo(all[0].t0, 1); });        // bağlı çizimler halkanın aralığını devralır
  await seekFraction(page, 0.75); await dragOnCanvas(page, [0.3, 0.6], [0.6, 0.4]);
  await seekFraction(page, 0.25);
  const r1 = (await rangeObjs(page)).filter((x) => x.type === "ring")[0], p1 = await ringPixels(page);
  await seekFraction(page, 0.75);
  const r2 = (await rangeObjs(page)).filter((x) => x.type === "ring")[0], p2 = await ringPixels(page);
  expect(Math.abs(r2.x - r1.x)).toBeGreaterThan(80);
  expect(p1.n).toBeGreaterThan(60); expect(p2.n).toBeGreaterThan(60);
  expect(errors).toEqual([]);
});

test("özellikler paneli: durak çizimi ↔ aralık çizimi ayrımı net görünür ve dönüştürülebilir", async ({ page }) => {
  const errors = await openApp(page); await loadVideo(page);
  await seekFraction(page, 0.4);
  await pickTool(page, "ring"); await clickOnCanvas(page, A);              // varsayılan tür: durak
  await pickTool(page, "select"); await clickOnCanvas(page, A);
  await page.evaluate(() => { (document.getElementById("rightPanel") as HTMLElement).hidden = false; });
  const badge = page.locator("#kindBox .badge2");
  await expect(badge).toHaveText("Durak çizimi");
  await page.locator("#kindSeg button", { hasText: "Aralık çizimi" }).click();
  await expect(page.locator("#kindBox .badge2")).toHaveText("Aralık çizimi");
  const st = await page.evaluate(() => { const s = (window as unknown as { __tac: { state: { stops: { objects: unknown[] }[]; rangeObjs: unknown[] } } }).__tac.state; return { stopObjs: s.stops.reduce((n, x) => n + x.objects.length, 0), range: s.rangeObjs.length }; });
  expect(st).toEqual({ stopObjs: 0, range: 1 });
  await expect(page.locator("#rngt0")).toBeVisible(); await expect(page.locator("#kfAdd")).toBeVisible();
  await page.locator("#kindSeg button", { hasText: "Durak çizimi" }).click();
  await expect(page.locator("#kindBox .badge2")).toHaveText("Durak çizimi");
  const st2 = await page.evaluate(() => { const s = (window as unknown as { __tac: { state: { stops: { objects: unknown[] }[]; rangeObjs: unknown[] } } }).__tac.state; return { stopObjs: s.stops.reduce((n, x) => n + x.objects.length, 0), range: s.rangeObjs.length }; });
  expect(st2).toEqual({ stopObjs: 1, range: 0 });
  expect(errors).toEqual([]);
});

test("durakta aralık çizimi arka planda görünür; durak ve aralık birlikte oynar", async ({ page }) => {
  const errors = await openApp(page); await loadVideo(page);
  await placeRing(page, [0.3, 0.6], 0.2);                                  // aralık çizimi 0.8 sn'den
  await setKind(page, "stop"); await seekFraction(page, 0.5);              // 2.0 sn: durak çiz
  await pickTool(page, "ring"); await clickOnCanvas(page, [0.7, 0.65]);
  await expect(page.locator("#vStopCount")).toHaveText("1 durak");
  const px = await ringPixels(page); expect(px.n).toBeGreaterThan(160);    // iki halka (biri arka plandaki aralık çizimi)
  await seekFraction(page, 0.02); await page.click("#vPlay");
  await page.waitForFunction(() => (window as unknown as { __tac: { video: HTMLVideoElement } }).__tac.video.currentTime > 2.0, null, { timeout: 8000 });
  await page.waitForTimeout(2200);                                         // durakta donmuş, giriş animasyonu bitti
  const frozen = await ringPixels(page); expect(frozen.n).toBeGreaterThan(110);
  await page.click("#vPlay");
  expect(errors).toEqual([]);
});

test("MP4 dışa aktarma: takip edilen halka çıktıda kare kare kayıyor", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = await openApp(page); await loadVideo(page);
  await placeRing(page); await seekFraction(page, 0.75); await dragOnCanvas(page, A, B);
  const [o] = await rangeObjs(page); const [k0, k1] = o.kf!;
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 90_000 }), page.evaluate(() => (document.getElementById("vExport") as HTMLElement).click())]);
  const file = (await dl.path())!; expect(fs.statSync(file).size).toBeGreaterThan(20_000);
  const b64 = fs.readFileSync(file).toString("base64");
  const times = [0.5, 1.3, 1.7, 2.0, 2.4, 2.8, 3.5];
  const res = await page.evaluate(async ({ data, times }) => {
    const bin = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const v = document.createElement("video"); v.muted = true; v.src = URL.createObjectURL(new Blob([bin], { type: "video/mp4" }));
    await new Promise<void>((r, j) => { v.onloadedmetadata = () => r(); v.onerror = () => j(new Error("çözülemedi")); });
    const out: { t: number; n: number; cx: number; cy: number }[] = [];
    for (const t of times) {
      await new Promise<void>((r) => { v.onseeked = () => r(); v.currentTime = t; });
      const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight; const g = c.getContext("2d")!; g.drawImage(v, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0, sx = 0, sy = 0;
      for (let i = 0, j = 0; i < d.length; i += 4, j++) if (d[i] > 190 && d[i + 1] > 150 && d[i + 2] < 110) { n++; sx += j % c.width; sy += Math.floor(j / c.width); }
      out.push({ t, n, cx: n ? sx / n : -1, cy: n ? sy / n : -1 });
    }
    return { dur: v.duration, w: v.videoWidth, out };
  }, { data: b64, times });
  expect(res.dur).toBeGreaterThan(3.5);
  const by = (t: number) => res.out.find((x) => x.t === t)!;
  expect(by(0.5).n).toBeLessThan(12);                                      // aralık öncesi: halka yok
  expect(by(3.5).n).toBeGreaterThan(30);                                   // aralık sürüyor (son anahtardan sonra sabit)
  // kare kare kayma: x, ilk anahtarla son anahtar arasında beklenen çizgide
  let prev = -1;
  for (const t of [1.3, 1.7, 2.0, 2.4, 2.8]) {
    const p = by(t); expect(p.n).toBeGreaterThan(30);
    const ex = mid(k0.v[0], k1.v[0], t, k0.t, k1.t) * (res.w / 640), ey = mid(k0.v[1], k1.v[1], t, k0.t, k1.t);
    expect(Math.abs(p.cx - ex)).toBeLessThan(14); expect(Math.abs(p.cy - ey)).toBeLessThan(14);
    expect(p.cx).toBeGreaterThan(prev); prev = p.cx;
  }
  expect(errors).toEqual([]);
});

test("proje: eski (şema alanı olmayan) dosyalar açılır; yeni dosya schemaVersion ve aralık çizimlerini kaydeder", async ({ page }) => {
  await page.addInitScript(() => {
    const store = { text: "", writes: 0 }; (window as unknown as Record<string, unknown>).__fs = store;
    const handle = { name: "proje.json", async createWritable() { return { async write(d: string) { store.text = d; store.writes++; }, async close() {} }; }, async getFile() { return new File([store.text], "proje.json", { type: "application/json" }); } };
    (window as unknown as Record<string, unknown>).showSaveFilePicker = async () => handle; (window as unknown as Record<string, unknown>).showOpenFilePicker = async () => [handle];
  });
  const errors = await openApp(page); await loadVideo(page);
  const setText = (txt: string) => page.evaluate((t) => { (window as unknown as { __fs: { text: string } }).__fs.text = t; }, txt);
  // v2.0/v2.1 biçiminde bir video projesi (schemaVersion ve range yok): durak açılır
  await setText(JSON.stringify({ app: "taktik-alan-cizici", v: 3, mode: "video", videoName: "pitch.mp4", W: 640, H: 360, teams: { A: "#FFD400", B: "#E53935" }, seq: 5, sens: 50, stops: [{ t: 1.6, hold: 5, anim: true, objects: [{ id: 1, type: "ring", x: 200, y: 200, style: "dolgulu", color: "@A", size: 26, op: 0.45, sw: 3, ground: true }] }] }));
  await page.keyboard.press("Control+o");
  await expect(page.locator("#vStopCount")).toHaveText("1 durak");
  // aralık çizimi + anahtar kare ekle, kaydet
  await placeRing(page); await seekFraction(page, 0.75); await dragOnCanvas(page, A, B);
  await page.keyboard.press("Control+s");
  await expect.poll(() => page.evaluate(() => (window as unknown as { __fs: { writes: number } }).__fs.writes)).toBeGreaterThan(0);
  const saved = JSON.parse(await page.evaluate(() => (window as unknown as { __fs: { text: string } }).__fs.text));
  expect(saved.schemaVersion).toBe(7); expect(saved.range).toHaveLength(1); expect(saved.range[0].kf).toHaveLength(2); expect(saved.stops).toHaveLength(1);
  // sil, sonra aynı dosyayı aç: aralık çizimi ve anahtar kareler geri gelir
  await page.keyboard.press("Delete"); expect(await rangeObjs(page)).toHaveLength(0);
  await page.keyboard.press("Control+o");
  await expect.poll(async () => (await rangeObjs(page)).length).toBe(1);
  expect((await rangeObjs(page))[0].kf).toHaveLength(2);
  expect(errors).toEqual([]);
});
