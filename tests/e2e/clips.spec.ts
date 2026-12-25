import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openApp } from "./helpers";

const FIX30 = path.resolve(process.cwd(), "tests/fixtures/pitch30.mp4");
test.setTimeout(150_000);
test.use({ actionTimeout: 10_000 });

type Tac = { state: { objects: unknown[]; stops: { t: number; hold: number; objects: unknown[] }[]; rangeObjs: unknown[]; engine: unknown }; video: HTMLVideoElement; code: { st: any; filter: any; sel: number | null; armed: any }; clips: { st: any }; present: any; tmpCount(): number; projectData(): string; emitClips(d?: boolean): void; emitCode(d?: boolean): void };
const tac = <T>(page: Page, fn: (t: Tac) => T) => page.evaluate(`(${fn.toString()})(window.__tac)`) as Promise<T>;

async function loadVideo(page: Page) {
  await page.setInputFiles("#file", FIX30);
  await page.waitForFunction(() => document.body.classList.contains("vmode"), null, { timeout: 15_000 });
  await page.waitForFunction(() => (window as any).__tac.video.readyState >= 2);
}
const seek = async (page: Page, t: number) => { await page.evaluate((x) => new Promise<void>((r) => { const v = (window as any).__tac.video as HTMLVideoElement; if (Math.abs(v.currentTime - x) < 1e-3) return r(); v.addEventListener("seeked", () => r(), { once: true }); v.currentTime = x; }), t); };
/** Test altyapısı: klip listesini doğrudan kurar (arayüz akışı ayrı testte denenir). */
async function setClips(page: Page, ranges: [number, number, string?][], opts: Record<string, unknown> = {}) {
  await page.evaluate(({ ranges, opts }) => {
    const t = (window as any).__tac;
    t.clips.st = { lists: [{ id: 1, name: "Maç Özeti", clips: ranges.map((r: any, i: number) => ({ id: i + 1, name: r[2] || `Klip ${i + 1}`, note: i === 0 ? "ilk not" : "", t0: r[0], t1: r[1], evId: null, draw: true })), trans: "fade", transSec: 0.5, cards: false, cardSec: 2, ...opts }], active: 1, seq: 50 };
    t.emitClips(false);
  }, { ranges, opts });
}
const planTotal = (page: Page) => page.evaluate(() => +(document.getElementById("plTotal") as HTMLElement).dataset.total!);
function probe(file: string) {
  const j = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,duration", "-of", "json", file]).toString());
  return { format: +j.format.duration, streams: j.streams as { codec_type: string; duration?: string }[] };
}
function meanColor(file: string, t: number): [number, number, number] {
  const b = execFileSync("ffmpeg", ["-v", "error", "-ss", String(t), "-i", file, "-frames:v", "1", "-vf", "scale=1:1:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  return [b[0], b[1], b[2]];
}

test.describe("klipler ve oynatma listesi (Faz 3b)", () => {
  // Kaydetme penceresi başsız testte açılamaz: bu testler bellek + indirme yolunu dener (yedek yol)
  test.beforeEach(async ({ page }) => { await page.addInitScript(() => { delete (window as any).showSaveFilePicker; }); });
  test("olaydan klip, süzgeçten toplu klip, elle aralık; sıralama (düğme ve sürükle-bırak), ad/not/giriş-çıkış", async ({ page }) => {
    const errors = await openApp(page); await loadVideo(page);
    await page.click(".modes [data-mode=code]");
    for (const [t, key] of [[4, "4"], [10, "3"], [18, "4"]] as const) { await seek(page, t); await page.keyboard.press(key); }
    expect(await tac(page, (t) => t.code.st.events.length)).toBe(3);
    await page.click(".tabs [data-tab=clips]");
    await expect(page.locator("#clipEmpty")).toBeVisible();
    // 1) seçili olaydan (son basılan olay seçili)
    await page.click("#clipFromSel");
    await expect(page.locator("#clipList .clip")).toHaveCount(1);
    expect(await tac(page, (t) => { const c = t.clips.st.lists[0].clips[0]; return [c.t0, c.t1, c.evId != null, c.name]; })).toEqual([10, 22, true, "Şut 18.0"]);
    // 2) süzgeçten toplu: yalnızca Şut olayları
    await page.click(".tabs [data-tab=code]"); await page.click("[data-fcat=sut]");
    await page.click(".tabs [data-tab=clips]"); await expect(page.locator("#clipFromFilter")).toContainText("(2)");
    await page.click("#clipFromFilter"); await expect(page.locator("#clipList .clip")).toHaveCount(3);
    // 3) elle aralık: giriş/çıkış işareti
    await seek(page, 25); await page.click("#markIn"); await seek(page, 28); await page.click("#markOut"); await page.click("#clipFromRange");
    await expect(page.locator("#clipList .clip")).toHaveCount(4);
    expect(await tac(page, (t) => t.clips.st.lists[0].clips.map((c: any) => [c.t0, c.t1]))).toEqual([[10, 22], [0, 8], [10, 22], [25, 28]]);
    // ad, not, giriş/çıkış düzenleme
    const row = page.locator("#clipList .clip").nth(3);
    await row.locator(".cname").fill("Duran top çalışması"); await row.locator(".cname").press("Tab");
    await page.locator("#clipList .clip").nth(3).locator(".cnote").fill("sol köşe"); await page.locator("#clipList .clip").nth(3).locator(".cnote").press("Tab");
    await page.locator("#clipList .clip").nth(3).locator(".tt1").fill("29.5"); await page.locator("#clipList .clip").nth(3).locator(".tt1").press("Tab");
    expect(await tac(page, (t) => { const c = t.clips.st.lists[0].clips[3]; return [c.name, c.note, c.t0, c.t1]; })).toEqual(["Duran top çalışması", "sol köşe", 25, 29.5]);
    // sıralama: düğmeyle yukarı, sürükle-bırakla
    const names = () => tac(page, (t) => t.clips.st.lists[0].clips.map((c: any) => c.name));
    const n0 = await names();
    await page.locator("#clipList .clip").nth(3).locator("[data-up]").click();
    expect(await names()).toEqual([n0[0], n0[1], n0[3], n0[2]]);
    await page.locator("#clipList .clip").nth(2).locator(".grip").dragTo(page.locator("#clipList .clip").nth(0).locator(".grip"));
    expect(await names()).toEqual([n0[3], n0[0], n0[1], n0[2]]);
    await page.locator("#clipList .clip").nth(1).locator("[data-del]").click();
    await expect(page.locator("#clipList .clip")).toHaveCount(3);
    // ikinci liste
    await page.click("#plNew"); await expect(page.locator("#plSel option")).toHaveCount(2); await expect(page.locator("#clipEmpty")).toBeVisible();
    await page.selectOption("#plSel", "1"); await expect(page.locator("#clipList .clip")).toHaveCount(3);
    expect(errors).toEqual([]);
  });

  test("klibe bağlı çizimler: aralıktaki durak ve aralık çizimleri sayılır", async ({ page }) => {
    const errors = await openApp(page); await loadVideo(page);
    await seek(page, 6); await page.click("#vAddStop");
    await page.evaluate(() => { const t = (window as any).__tac; t.state.rangeObjs.push({ id: 900, type: "ring", x: 100, y: 100, style: "dolgulu", color: "@A", size: 26, t0: 5, t1: 8 }); });
    await setClips(page, [[4, 9, "içeren"], [10, 14, "dışarıda"]]);
    await page.click(".tabs [data-tab=clips]");
    await expect(page.locator("#clipList .clip").nth(0).locator(".links")).toHaveText("1 durak · 1 aralık çizimi");
    await expect(page.locator("#clipList .clip").nth(1).locator(".links")).toHaveText("0 durak · 0 aralık çizimi");
    expect(errors).toEqual([]);
  });

  test("playlist MP4: süre = klipler + durak donması + geçişler + başlık kartları (ffprobe, ±1 kare); kart ve klip kareleri", async ({ page }) => {
    const errors = await openApp(page); await loadVideo(page);
    await seek(page, 6); await page.click("#vAddStop");                       // 6. sn'de durak, donma 2 sn
    await tac(page, (t) => { t.state.stops[0].hold = 2; });
    await setClips(page, [[0, 2, "Birinci"], [5, 8, "Durakli klip"], [10, 11.5, "Üçüncü"]], { cards: true, cardSec: 2, trans: "fade", transSec: 0.5 });
    await page.click(".tabs [data-tab=clips]");
    const expected = 2 + (3 + 2) + 1.5 + 2 * 0.5 + 3 * 2;                      // 15.5
    expect(await planTotal(page)).toBeCloseTo(expected, 3);
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120_000 }), page.click("#plExport")]);
    expect(dl.suggestedFilename()).toBe("Mac_Ozeti_playlist.mp4");
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "tac-pl-")), "pl.mp4"); await dl.saveAs(file);
    const p = probe(file);
    expect(Math.abs(p.format - expected)).toBeLessThanOrEqual(1 / 30 + 0.012);
    const types = p.streams.map((s) => s.codec_type).sort(); expect(types).toEqual(["audio", "video"]);
    for (const s of p.streams) expect(Math.abs(+(s.duration || 0) - expected)).toBeLessThan(0.1);
    // kare içeriği: ilk 2 sn başlık kartı (koyu), sonra klip (yeşil saha)
    const card = meanColor(file, 1.0), clip = meanColor(file, 3.0);
    expect(Math.max(...card)).toBeLessThan(80); expect(clip[1]).toBeGreaterThan(card[1] + 40);
    // geçiş: ikinci kartın başladığı yerde (klip1 bitişi 4.0 → solma 4.0–4.5) orta noktada kare siyaha yakın
    const mid = meanColor(file, 4.25); expect(Math.max(...mid)).toBeLessThan(40);
    expect(errors).toEqual([]);
  });

  test("playlist MP4: kesme geçişi ve kartsız toplam = yalnızca klip süreleri", async ({ page }) => {
    const errors = await openApp(page); await loadVideo(page);
    await setClips(page, [[1, 3], [8, 10.5], [20, 22]], { cards: false, trans: "cut" });
    await page.click(".tabs [data-tab=clips]");
    expect(await planTotal(page)).toBeCloseTo(6.5, 3);
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120_000 }), page.click("#plExport")]);
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "tac-pl-")), "pl.mp4"); await dl.saveAs(file);
    expect(Math.abs(probe(file).format - 6.5)).toBeLessThanOrEqual(1 / 30 + 0.012);
    expect(errors).toEqual([]);
  });
});

test.describe("sun modu (Faz 3b)", () => {
  test("klip geçişi (←/→), Boşluk oynat/durdur, klip sonu, yan şerit; lazer sönüyor ve kaydedilmiyor", async ({ page }) => {
    const errors = await openApp(page); await loadVideo(page);
    await setClips(page, [[2, 4, "Pres kazanımı"], [10, 13, "Şut"], [20, 22, "Korner"]]);
    const proj0 = await tac(page, (t) => t.projectData()), objs0 = await tac(page, (t) => t.state.objects.length);
    await page.click(".modes [data-mode=present]");
    await expect(page.locator("#pres")).toBeVisible(); await expect(page.locator("#presName")).toHaveText("Pres kazanımı"); await expect(page.locator("#presPos")).toHaveText("1 / 3");
    await expect(page.locator("#presList li")).toHaveCount(3);
    await page.waitForFunction(() => Math.abs((window as any).__tac.video.currentTime - 2) < 0.05);
    // ← / → klip değiştirir ve klibin başına gider
    await page.keyboard.press("ArrowRight"); await expect(page.locator("#presName")).toHaveText("Şut");
    await page.waitForFunction(() => Math.abs((window as any).__tac.video.currentTime - 10) < 0.05);
    await page.keyboard.press("ArrowLeft"); await expect(page.locator("#presName")).toHaveText("Pres kazanımı");
    await page.keyboard.press("ArrowLeft"); await expect(page.locator("#presName")).toHaveText("Pres kazanımı");   // ilk klipte kalır
    // Boşluk: oynat → klibin sonunda durur (t1'i aşmaz)
    await page.keyboard.press("Space");
    await page.waitForFunction(() => (window as any).__tac.present.playing === true);
    await page.waitForFunction(() => (window as any).__tac.present.playing === false, null, { timeout: 15_000 });
    const tEnd = await tac(page, (t) => t.video.currentTime); expect(tEnd).toBeGreaterThan(3.8); expect(tEnd).toBeLessThan(4.3);
    // Boşluk ile oynat, tekrar Boşluk ile durdur
    await page.keyboard.press("ArrowRight"); await page.keyboard.press("Space");
    await page.waitForFunction(() => (window as any).__tac.video.currentTime > 10.4);
    await page.keyboard.press("Space"); expect(await tac(page, (t) => !!t.state.engine)).toBe(false);
    // yan şerit: S ile aç/kapat, listeden klibe atla
    await expect(page.locator("#presStrip")).toBeVisible(); await page.keyboard.press("s"); await expect(page.locator("#presStrip")).toBeHidden(); await page.keyboard.press("s");
    await page.locator("#presList li").nth(2).click(); await expect(page.locator("#presName")).toHaveText("Korner");
    // lazer: kaydedilmez, 2 sn'de söner
    const box = (await page.locator("#pcv").boundingBox())!;
    await page.mouse.move(box.x + 100, box.y + 100); for (let i = 0; i < 12; i++) await page.mouse.move(box.x + 100 + i * 20, box.y + 100 + i * 8);
    expect(await tac(page, (t) => t.present.laser.length)).toBeGreaterThan(5);
    const ink = () => page.evaluate(() => { const c = document.getElementById("pcv") as HTMLCanvasElement, d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) n++; return n; });
    await expect.poll(ink).toBeGreaterThan(200);
    expect(await tac(page, (t) => t.state.objects.length)).toBe(objs0); expect(await tac(page, (t) => t.projectData())).toBe(proj0);
    await page.waitForFunction(() => (window as any).__tac.present.laser.length === 0, null, { timeout: 6000 });
    await expect.poll(ink).toBe(0);
    // geçici kalem ve halka: Esc ile temizlenir; projeye girmez
    await page.keyboard.press("2"); await page.mouse.move(box.x + 200, box.y + 200); await page.mouse.down(); await page.mouse.move(box.x + 300, box.y + 260, { steps: 6 }); await page.mouse.up();
    await page.keyboard.press("3"); await page.mouse.click(box.x + 400, box.y + 150);
    expect(await tac(page, (t) => [t.present.pen.length, t.present.rings.length, t.tmpCount()])).toEqual([1, 1, 2]);
    expect(await tac(page, (t) => t.projectData())).toBe(proj0);
    await page.keyboard.press("Escape"); expect(await tac(page, (t) => t.tmpCount())).toBe(0);
    // çıkış: Çiz moduna dönünce arayüz geri gelir
    await page.keyboard.press("x"); await expect(page.locator("#pres")).toBeHidden(); await expect(page.locator("#toolbar")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("sunumda durak donar ve Boşluk ile devam eder; otomatik ilerleme", async ({ page }) => {
    const errors = await openApp(page); await loadVideo(page);
    await seek(page, 3); await page.click("#vAddStop"); await tac(page, (t) => { t.state.stops[0].hold = 1.5; });
    await setClips(page, [[1, 5, "Duraklı"], [10, 11, "İkinci"]]);
    await page.click(".modes [data-mode=present]"); await expect(page.locator("#presName")).toHaveText("Duraklı");
    await page.keyboard.press("Space");
    await page.waitForFunction(() => !!(window as any).__tac.state.engine?.frozen, null, { timeout: 10_000 });
    const tf = await tac(page, (t) => t.video.currentTime); expect(Math.abs(tf - 3)).toBeLessThan(0.25);
    await page.waitForTimeout(1800); expect(await tac(page, (t) => !!(t.state.engine as any)?.frozen)).toBe(true);   // bekler (hold geçse de)
    await page.keyboard.press("Space");
    await page.waitForFunction(() => (window as any).__tac.video.currentTime > 3.4);
    await page.waitForFunction(() => (window as any).__tac.present.playing === false, null, { timeout: 15_000 });
    // otomatik ilerleme: duraksız iki klip
    await tac(page, (t) => { t.clips.st.lists[0].clips = [{ id: 71, name: "A", note: "", t0: 12, t1: 13, evId: null, draw: true }, { id: 72, name: "B", note: "", t0: 15, t1: 16, evId: null, draw: true }]; t.emitClips(false); });
    await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowLeft"); await expect(page.locator("#presName")).toHaveText("A");
    await page.waitForFunction(() => Math.abs((window as any).__tac.video.currentTime - 12) < 0.05);
    await page.check("#presAuto"); await page.keyboard.press("Space");
    await page.waitForFunction(() => (window as any).__tac.present.idx === 1, null, { timeout: 15_000 });
    await expect(page.locator("#presName")).toHaveText("B");
    await page.waitForFunction(() => (window as any).__tac.present.playing === false && (window as any).__tac.video.currentTime > 15.8, null, { timeout: 15_000 });
    expect(errors).toEqual([]);
  });
});

test.describe("veri matrisi, yapışkan seçim, geri alma (Faz 3b)", () => {
  async function seedEvents(page: Page) {
    await tac(page, (t) => {
      const s = t.code.st; s.roster = [{ id: "A9", team: "A", no: 9, name: "", pos: "" }, { id: "A10", team: "A", no: 10, name: "", pos: "" }];
      const mk = (id: number, cat: string, t0: number, tags: string[], players: string[]) => ({ id, cat, t: t0 + 3, t0, t1: t0 + 6, tags, players, note: "" });
      s.events = [mk(1, "sut", 2, ["Başarılı", "Hücum"], ["A9"]), mk(2, "sut", 10, ["Başarısız"], ["A9", "A10"]), mk(3, "gol", 20, ["Başarılı", "Hücum"], ["A10"]), mk(4, "pres", 5, [], [])]; s.seq = 5;
      t.emitCode(false);
    });
  }
  test("matris: sayımlar, eksen seçimi, hücre → süzgeç → playlist'e ekle, CSV", async ({ page }) => {
    const errors = await openApp(page); await loadVideo(page); await page.click(".modes [data-mode=code]"); await seedEvents(page);
    await page.click('summary:has-text("Veri matrisi")');
    const cell = (r: string, c: string) => page.locator(`#matrix td[data-r="${r}"][data-c="${c}"]`);
    await expect(cell("sut", "A9")).toHaveText("2"); await expect(cell("sut", "A10")).toHaveText("1"); await expect(cell("gol", "A10")).toHaveText("1"); await expect(cell("pres", "")).toHaveText("1");
    // eksen: satır = kod, sütun = bölge grubu
    await page.selectOption("#mxCol", "grp:bolge");
    await expect(cell("sut", "Hücum")).toHaveText("1"); await expect(cell("gol", "Hücum")).toHaveText("1");
    await page.selectOption("#mxCol", "tag"); await expect(cell("sut", "Başarılı")).toHaveText("1"); await expect(cell("sut", "Başarısız")).toHaveText("1");
    // satır = oyuncu
    await page.selectOption("#mxRow", "player"); await expect(cell("A9", "Başarılı")).toHaveText("1"); await expect(cell("A10", "Başarısız")).toHaveText("1");
    await page.selectOption("#mxRow", "cat"); await page.selectOption("#mxCol", "player");
    // hücre tıklama: olaylar süzülür
    await cell("sut", "A9").click();
    await expect(page.locator("#mxCell")).toContainText("2 olay süzüldü");
    expect(await tac(page, (t) => t.code.filter.ids)).toEqual([1, 2]);
    await expect(page.locator('.ev-row[data-cat=sut] .ev-bar')).toHaveCount(2); await expect(page.locator('.ev-row[data-cat=gol] .ev-bar')).toHaveCount(0);
    await expect(page.locator("#filterInfo")).toHaveText("2 / 4 olay gösteriliyor");
    // tek tıkla playlist'e ekle
    await page.click("#mxAddClips");
    expect(await tac(page, (t) => t.clips.st.lists[0].clips.map((c: any) => [c.t0, c.evId]))).toEqual([[2, 1], [10, 2]]);
    await page.click("#mxClear"); await expect(page.locator("#mxCell")).toHaveCount(0); expect(await tac(page, (t) => t.code.filter.ids)).toBeNull();
    // CSV
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#mxCsv")]);
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "tac-mx-")), "m.csv"); await dl.saveAs(f);
    const lines = fs.readFileSync(f, "utf8").replace(/^﻿/, "").split("\r\n");
    expect(lines[0]).toBe("Kod \\ Oyuncu,A 9,A 10,(yok),Toplam");
    expect(lines.find((l) => l.startsWith("Şut,"))).toBe("Şut,2,1,0,2"); expect(lines[lines.length - 1]).toBe("Toplam,2,2,1,4");
    expect(errors).toEqual([]);
  });

  test("yapışkan seçim: etiket ve oyuncu Esc olmadan sonraki olaylara uygulanır ve kalır; kapalıyken eski davranış", async ({ page }) => {
    const errors = await openApp(page); await loadVideo(page); await page.click(".modes [data-mode=code]");
    await page.click('[data-add-player=A]'); await seek(page, 5);
    // kapalı (varsayılan): basıştan sonra chip son olayı düzenler
    await page.keyboard.press("4"); await page.click('.chip[data-tag="Başarılı"]');
    expect(await tac(page, (t) => t.code.st.events.map((e: any) => e.tags))).toEqual([["Başarılı"]]);
    // aç
    await page.check("#codeSticky");
    await page.click('.chip[data-tag="Hücum"]'); await page.click('.chip[data-player=A1]');
    expect(await tac(page, (t) => t.code.st.events.map((e: any) => e.tags))).toEqual([["Başarılı"]]);   // eski olay değişmedi
    await seek(page, 9); await page.keyboard.press("4"); await seek(page, 15); await page.keyboard.press("3");
    const ev = await tac(page, (t) => t.code.st.events.map((e: any) => [e.tags, e.players]));
    expect(ev[1]).toEqual([["Hücum"], ["A1"]]); expect(ev[2]).toEqual([["Hücum"], ["A1"]]);           // iki olaya da uygulandı
    await expect(page.locator('.chip[data-tag="Hücum"]').first()).toHaveAttribute("aria-pressed", "true");  // basıştan sonra da seçili
    // seçili olay kendi bölümünde düzenlenir, armed bozulmaz
    await page.locator('#evChips .chip[data-tag="Sol"]').click();
    expect(await tac(page, (t) => [t.code.st.events[2].tags, t.code.armed.tags])).toEqual([["Hücum", "Sol"], ["Hücum"]]);
    await page.click("#armedClear"); expect(await tac(page, (t) => [t.code.armed.tags, t.code.armed.players])).toEqual([[], []]);
    await page.reload(); await openApp(page); await loadVideo(page); await page.click(".modes [data-mode=code]");   // tercih kalıcı
    await expect(page.locator("#codeSticky")).toBeChecked();
    expect(errors).toEqual([]);
  });

  test("durak ↔ aralık dönüşümü geri alınır ve yinelenir", async ({ page }) => {
    const errors = await openApp(page); await loadVideo(page);
    await seek(page, 8);
    await page.evaluate(() => (document.querySelector("#tools button[data-tool=ring]") as HTMLElement).click());
    const b = (await page.locator("#cv").boundingBox())!; await page.mouse.click(b.x + b.width * 0.4, b.y + b.height * 0.6);
    await page.evaluate(() => (document.querySelector("#tools button[data-tool=select]") as HTMLElement).click());
    await page.mouse.click(b.x + b.width * 0.4, b.y + b.height * 0.6);
    const counts = () => tac(page, (t) => [t.state.stops.length, t.state.stops.reduce((n: number, s: any) => n + s.objects.length, 0), t.state.rangeObjs.length]);
    expect(await counts()).toEqual([1, 1, 0]);
    await page.locator("#kindSeg button", { hasText: "Aralık çizimi" }).click();
    expect(await counts()).toEqual([1, 0, 1]);
    await page.keyboard.press("Control+z"); expect(await counts()).toEqual([1, 1, 0]);
    await expect(page.locator("#kindBox .badge2")).toHaveText("Durak çizimi");
    await page.keyboard.press("Control+y"); expect(await counts()).toEqual([1, 0, 1]);
    // aralık → durak: yeni durak oluşur; geri al durağı kaldırır, yinele geri getirir
    await seek(page, 12);
    await page.mouse.click(b.x + b.width * 0.4, b.y + b.height * 0.6);
    await page.locator("#kindSeg button", { hasText: "Durak çizimi" }).click();
    const c1 = await counts(); expect(c1[0]).toBe(2); expect(c1[2]).toBe(0);
    await page.keyboard.press("Control+z"); expect(await counts()).toEqual([1, 0, 1]);
    await page.keyboard.press("Control+y"); expect(await counts()).toEqual(c1);
    expect(errors).toEqual([]);
  });

  test("v6 projesi (klip yok) açılır; kaydedince v7 ve klipler yazılır, yeniden açınca geri gelir", async ({ page }) => {
    await page.addInitScript(() => {
      const store = { text: "", writes: 0 }; (window as any).__fs = store;
      const handle = { name: "proje.json", async createWritable() { return { async write(d: string) { store.text = d; store.writes++; }, async close() {} }; }, async getFile() { return new File([store.text], "proje.json", { type: "application/json" }); } };
      (window as any).showSaveFilePicker = async () => handle; (window as any).showOpenFilePicker = async () => [handle];
    });
    const errors = await openApp(page); await loadVideo(page);
    const v6 = { app: "taktik-alan-cizici", v: 3, schemaVersion: 6, mode: "video", videoName: "pitch30.mp4", W: 640, H: 360, teams: { A: "#FFD400", B: "#E53935" }, seq: 3, sens: 50, range: [], stops: [], code: { buttons: [], tagGroups: [], roster: [], events: [{ id: 1, cat: "sut", t: 5, t0: 3, t1: 9, tags: [], players: [], note: "" }], seq: 2 } };
    await page.evaluate((t) => { (window as any).__fs.text = t; }, JSON.stringify(v6));
    await page.keyboard.press("Control+o");
    await expect.poll(() => tac(page, (t) => t.code.st.events.length)).toBe(1);
    expect(await tac(page, (t) => t.clips.st.lists.length)).toBe(0);
    await page.click(".tabs [data-tab=clips]"); await expect(page.locator("#clipEmpty")).toBeVisible();
    await page.click("#plNew"); await page.click(".tabs [data-tab=code]");
    await page.evaluate(() => { const t = (window as any).__tac; t.code.sel = 1; t.emitCode(false); }); await page.click(".tabs [data-tab=clips]"); await page.click("#clipFromSel");
    await page.keyboard.press("Control+s");
    await expect.poll(() => page.evaluate(() => (window as any).__fs.writes)).toBeGreaterThan(0);
    const saved = JSON.parse(await page.evaluate(() => (window as any).__fs.text));
    expect(saved.schemaVersion).toBe(7); expect(saved.clips.lists[0].clips).toHaveLength(1); expect(saved.clips.lists[0].clips[0]).toMatchObject({ t0: 3, t1: 9, evId: 1 });
    await tac(page, (t) => { t.clips.st = { lists: [], active: null, seq: 1 }; t.emitClips(false); });
    await page.keyboard.press("Control+o");
    await expect.poll(() => tac(page, (t) => t.clips.st.lists.length)).toBe(1);
    expect(errors).toEqual([]);
  });
});
