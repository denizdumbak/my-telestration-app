/* eslint-disable @typescript-eslint/no-explicit-any */
import { expect, test } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FIXTURE, launch, menuCmd, saveCalls, stubDialogs, tac } from "./app";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "tac-t-"));
const pickTool = (page: import("@playwright/test").Page, t: string) => page.evaluate((x) => (document.querySelector(`#tools button[data-tool=${x}]`) as HTMLElement).click(), t);
async function click(page: import("@playwright/test").Page, fx: number, fy: number) {
  const b = (await page.locator("#cv").boundingBox())!; await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy);
}

test("1. uygulama açılır: güvenlik ayarları, yerel yazı tipleri, uzak istek yok", async () => {
  const L = await launch();
  try {
    const { page, app } = L;
    expect(page.url()).toBe("tac://app/index.html");
    expect(await page.title()).toBe("Taktik Alan Çizici");
    const env = await page.evaluate(() => ({ bridge: !!(window as unknown as { tac?: { isElectron: boolean } }).tac?.isElectron, req: typeof (window as unknown as { require?: unknown }).require, proc: typeof (window as unknown as { process?: unknown }).process, keys: Object.keys((window as unknown as { tac: object }).tac).sort() }));
    expect(env.bridge).toBe(true); expect(env.req).toBe("undefined"); expect(env.proc).toBe("undefined");
    expect(env.keys).toEqual(["exportFile", "isElectron", "media", "onMenu", "onOpen", "prefs", "present", "project", "ready", "version"]);
    const wp = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0].webContents; return { sandboxed: (w as unknown as { isSandboxed?: () => boolean }).isSandboxed?.() ?? null, menu: true }; });
    if (wp.sandboxed !== null) expect(wp.sandboxed).toBe(true);
    // yazı tipleri pakete gömülü ve yüklenir
    const fonts = await page.evaluate(async () => { await document.fonts.load('600 40px "Barlow Condensed"'); await document.fonts.ready; return [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family); });
    expect(fonts.join(",")).toContain("Barlow");
    // CSP başlığı ve dış kaynak yasağı
    const blocked = await page.evaluate(async () => { try { await fetch("https://example.com/"); return false; } catch (_) { return true; } });
    expect(blocked).toBe(true);
    // yerel menü
    const labels = await app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.map((i) => i.label));
    expect(labels).toEqual(["Dosya", "Düzen", "Görünüm", "Yardım"]);
    expect(L.errors).toEqual([]);
  } finally { await L.close(); }
});

test("2. video açılır (diskten akış), 3. çizim yapılır", async () => {
  const L = await launch();
  try {
    const { page, app } = L;
    await stubDialogs(app, { open: [FIXTURE] });
    await menuCmd(app, "Görüntü / video aç…");
    await page.waitForFunction(() => document.body.classList.contains("vmode"), null, { timeout: 20_000 });
    const v = await page.evaluate(() => { const t = (window as unknown as { __tac: { video: HTMLVideoElement } }).__tac.video; const c = document.createElement("canvas"); c.width = 8; c.height = 8; const g = c.getContext("2d")!; g.drawImage(t, 0, 0, 8, 8); let tainted = false; try { g.getImageData(0, 0, 8, 8); } catch (_) { tainted = true; } return { src: t.src.slice(0, 26), dur: t.duration, w: t.videoWidth, tainted }; });
    expect(v.src).toBe("tac://app/__media/"+ v.src.slice(18)); expect(v.dur).toBeGreaterThan(3.5); expect(v.w).toBe(640); expect(v.tainted).toBe(false);
    // arama (Range isteği) çalışıyor mu
    const seeked = await page.evaluate(() => new Promise<number>((r) => { const t = (window as unknown as { __tac: { video: HTMLVideoElement } }).__tac.video; t.onseeked = () => r(t.currentTime); t.currentTime = 2.5; }));
    expect(Math.abs(seeked - 2.5)).toBeLessThan(0.1);
    await pickTool(page, "ring"); await click(page, 0.4, 0.6);
    expect((await tac(page)).n).toBeGreaterThan(0);
    expect(L.errors).toEqual([]);
  } finally { await L.close(); }
});

test("4. proje kaydedilir (.tac), Ctrl+S aynı dosyanın üzerine yazar, yeniden açılır; eski .json açılır", async () => {
  const L = await launch(); const dir = tmp();
  try {
    const { page, app } = L;
    const target = path.join(dir, "mac1.tac");
    await stubDialogs(app, { save: [target], open: [target] });
    await pickTool(page, "ring"); await click(page, 0.3, 0.5); await click(page, 0.6, 0.5);
    const n0 = (await tac(page)).n;
    await page.keyboard.press("Control+s");
    await expect.poll(() => fs.existsSync(target)).toBe(true);
    expect(await saveCalls(app)).toBe(1);
    const j1 = JSON.parse(fs.readFileSync(target, "utf8")); expect(j1.objects.length).toBe(n0);
    // ikinci Ctrl+S: diyalog yok, aynı dosya güncellenir
    await click(page, 0.5, 0.3); const n1 = (await tac(page)).n; expect(n1).toBe(n0 + 1);
    await page.keyboard.press("Control+s");
    await expect.poll(() => JSON.parse(fs.readFileSync(target, "utf8")).objects.length).toBe(n1);
    expect(await saveCalls(app)).toBe(1);
    expect((await tac(page)).projFile).toBe("mac1.tac");
    // yeni boş duruma getir (çizimleri sil), projeyi aç
    await page.evaluate(() => { const t = (window as unknown as { __tac: { setObjects(o: unknown[]): void } }).__tac; t.setObjects([]); });
    expect((await tac(page)).n).toBe(0);
    await page.keyboard.press("Control+o");
    await expect.poll(async () => (await tac(page)).n).toBe(n1);
    // eski .json projesi de açılır
    const legacy = path.join(dir, "eski.json"); fs.copyFileSync(target, legacy);
    await page.evaluate(() => { (window as unknown as { __tac: { setObjects(o: unknown[]): void } }).__tac.setObjects([]); });
    await stubDialogs(app, { open: [legacy] });
    await menuCmd(app, "Proje aç…");
    await expect.poll(async () => (await tac(page)).n).toBe(n1);
    expect((await tac(page)).projFile).toBe("eski.json");
    expect(L.errors).toEqual([]);
  } finally { await L.close(); }
});

test("5. MP4 dışa aktarma diske yazılır; 6. tercihler userData'da kalır; 7. son açılanlar ve komut satırıyla açılış", async () => {
  const L = await launch(); const dir = tmp(); const out = path.join(dir, "cikti_analiz.mp4"); const proj = path.join(dir, "p.tac");
  try {
    const { page, app } = L;
    await stubDialogs(app, { open: [FIXTURE], save: [out, proj] });
    await menuCmd(app, "Görüntü / video aç…");
    await page.waitForFunction(() => document.body.classList.contains("vmode"), null, { timeout: 20_000 });
    // 1.6 sn civarında durakta halka
    const tr = (await page.locator("#vTrack").boundingBox())!; await page.mouse.click(tr.x + tr.width * 0.4, tr.y + tr.height / 2); await page.waitForTimeout(500);
    await pickTool(page, "ring"); await click(page, 0.4, 0.62);
    await page.evaluate(() => (document.getElementById("vExport") as HTMLElement).click());
    await expect.poll(() => fs.existsSync(out) && fs.statSync(out).size, { timeout: 120_000 }).toBeGreaterThan(20_000);
    const probe = (await import("node:child_process")).execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,duration", "-of", "csv", out]).toString();
    expect(probe).toContain("h264"); expect(probe).toMatch(/aac|opus/);   // Linux Chromium AAC kodlayıcısı yok: uygulama Opus ses izine düşer (Windows/macOS: AAC)
    expect(fs.existsSync(out + ".part")).toBe(false);
    // tercih
    await page.evaluate(() => (window as unknown as { tac: { prefs: { set(k: string, v: string): void } } }).tac.prefs.set("tac-test", "42"));
    await page.keyboard.press("Control+s"); await expect.poll(() => fs.existsSync(proj)).toBe(true);
    await page.waitForTimeout(600);
  } finally { await L.close(); }
  expect(JSON.parse(fs.readFileSync(path.join(L.userData, "prefs.json"), "utf8"))["tac-test"]).toBe("42");
  const st = JSON.parse(fs.readFileSync(path.join(L.userData, "settings.json"), "utf8"));
  expect(st.recent[0]).toBe(proj); expect(st.autoUpdate).toBe(false); expect(st.dirs.exportDir).toBe(dir);
  // ikinci açılış: tercih okunur, komut satırındaki proje açılır (dosya ilişkisi / çift tıklama yolu)
  const L2 = await launch({ userData: L.userData, extraArgs: [proj] });
  try {
    expect(await L2.page.evaluate(() => (window as unknown as { tac: { prefs: { all: Record<string, string> } } }).tac.prefs.all["tac-test"])).toBe("42");
    await expect.poll(async () => (await tac(L2.page)).projFile, { timeout: 20_000 }).toBe("p.tac");
    const labels = await L2.app.evaluate(({ Menu }) => { const f = Menu.getApplicationMenu()!.items[0].submenu!.items.find((i) => i.label === "Son açılanlar")!; return f.submenu!.items.map((i) => i.label); });
    expect(labels[0]).toBe("p.tac");
  } finally { await L2.close(); }
});

test("8. sürükle-bırak: yerel dosya yolundan video açılır; yolu olmayan sahte dosya reddedilir", async () => {
  const L = await launch();
  try {
    const { page } = L;
    // gerçek OS sürüklemesi otomatikleştirilemez: yola bağlı gerçek bir File'ı (dosya girdisinden) bırakma olayıyla veririz
    await page.evaluate(() => { const i = document.createElement("input"); i.type = "file"; i.id = "dropsrc"; document.body.append(i); });
    const fake = await page.evaluate(async () => (window as unknown as { tac: { media: { fromDrop(f: File): Promise<unknown> } } }).tac.media.fromDrop(new File(["x"], "sahte.mp4")));
    expect(fake).toBeNull();
    await page.setInputFiles("#dropsrc", FIXTURE);
    await page.evaluate(() => { const f = (document.getElementById("dropsrc") as HTMLInputElement).files![0]; const dt = new DataTransfer(); dt.items.add(f); window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true })); });
    await page.waitForFunction(() => document.body.classList.contains("vmode"), null, { timeout: 20_000 });
    expect(await page.evaluate(() => (window as unknown as { __tac: { video: HTMLVideoElement } }).__tac.video.src.startsWith("tac://app/__media/"))).toBe(true);
    expect(L.errors).toEqual([]);
  } finally { await L.close(); }
});

test("9. kodlama (Faz 3a): kısayolla olay kaydı, proje kaydı ve yeniden açılış, CSV dışa aktarma diske yazılır", async () => {
  const L = await launch(); const dir = tmp(); const proj = path.join(dir, "kod.tac"), csv = path.join(dir, "olaylar.csv");
  const FIX30 = path.resolve(process.cwd(), "tests/fixtures/pitch30.mp4");
  try {
    const { page, app } = L;
    await stubDialogs(app, { open: [FIX30], save: [proj, csv] });
    await menuCmd(app, "Görüntü / video aç…");
    await page.waitForFunction(() => document.body.classList.contains("vmode"), null, { timeout: 20_000 });
    await page.click(".modes [data-mode=code]");
    const ev = () => page.evaluate(() => (window as unknown as { __tac: { code: { st: { events: { cat: string; t0: number; t1: number }[] } } } }).__tac.code.st.events);
    await page.evaluate(() => { (window as unknown as { __tac: { video: HTMLVideoElement } }).__tac.video.currentTime = 10; }); await page.waitForTimeout(400);
    await page.keyboard.press("4"); await page.keyboard.press("0");            // şut, gol
    let e = await ev(); expect(e.map((x) => x.cat)).toEqual(["sut", "gol"]); expect(e[0].t0).toBeCloseTo(2, 1); expect(e[0].t1).toBeCloseTo(14, 1);
    await expect(page.locator(".ev-row[data-cat=sut] .ev-bar")).toHaveCount(1);
    await page.keyboard.press("Control+s"); await expect.poll(() => fs.existsSync(proj)).toBe(true);
    const saved = JSON.parse(fs.readFileSync(proj, "utf8")); expect(saved.schemaVersion).toBe(7); expect(saved.code.events).toHaveLength(2);
    // CSV: panelden dışa aktar → yerel kayıt penceresi → diske yazılır
    await page.click('summary:has-text("İçe / dışa aktar")'); await page.click("#expCsv");
    await expect.poll(() => fs.existsSync(csv) && fs.statSync(csv).size, { timeout: 15_000 }).toBeGreaterThan(40);
    expect(fs.readFileSync(csv, "utf8")).toContain("Şut");
    // olayları sil, projeyi aç: geri gelir
    await page.evaluate(() => { (window as unknown as { __tac: { code: { st: { events: unknown[] } } } }).__tac.code.st.events.length = 0; });
    await stubDialogs(app, { open: [proj] }); await page.keyboard.press("Control+o");
    await expect.poll(async () => (await ev()).length, { timeout: 20_000 }).toBe(2);
    expect(L.errors).toEqual([]);
  } finally { await L.close(); }
});

test("10. klipler (Faz 3b): oynatma listesi MP4 diske yazılır (süre = plan), Sun modu tam ekrana geçip döner, klipler projeyle kaydedilir", async () => {
  const L = await launch(); const dir = tmp(); const out = path.join(dir, "liste.mp4"), proj = path.join(dir, "k.tac");
  const FIX30 = path.resolve(process.cwd(), "tests/fixtures/pitch30.mp4");
  try {
    const { page, app } = L;
    await stubDialogs(app, { open: [FIX30], save: [out, proj] });
    await menuCmd(app, "Görüntü / video aç…");
    await page.waitForFunction(() => document.body.classList.contains("vmode"), null, { timeout: 20_000 });
    await page.evaluate(() => {
      const t = (window as any).__tac;
      t.clips.st = { lists: [{ id: 1, name: "Liste", clips: [{ id: 1, name: "A", note: "n", t0: 1, t1: 3, evId: null, draw: true }, { id: 2, name: "B", note: "", t0: 10, t1: 12.5, evId: null, draw: true }], trans: "fade", transSec: 0.5, cards: true, cardSec: 1.5 }], active: 1, seq: 5 };
      t.emitClips(false);
    });
    await page.click(".tabs [data-tab=clips]");
    const plan = await page.evaluate(() => +(document.getElementById("plTotal") as HTMLElement).dataset.total!);
    expect(plan).toBeCloseTo(2 + 2.5 + 0.5 + 2 * 1.5, 3);
    await page.click("#plExport");
    await expect.poll(() => fs.existsSync(out) && fs.statSync(out).size, { timeout: 120_000 }).toBeGreaterThan(20_000);
    expect(fs.existsSync(out + ".part")).toBe(false);
    const dur = +(await import("node:child_process")).execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]).toString().trim();
    expect(Math.abs(dur - plan)).toBeLessThanOrEqual(1 / 30 + 0.012);
    // Sun: tam ekran (tek ekranda aynı ekranda), klip değişir, çıkınca pencere eski hâline döner
    await page.click(".modes [data-mode=present]"); await expect(page.locator("#presName")).toHaveText("A");
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen())).toBe(true);
    await page.keyboard.press("ArrowRight"); await expect(page.locator("#presName")).toHaveText("B");
    await page.keyboard.press("x");
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen())).toBe(false);
    // klipler projeyle gider
    await page.keyboard.press("Control+s"); await expect.poll(() => fs.existsSync(proj)).toBe(true);
    const saved = JSON.parse(fs.readFileSync(proj, "utf8")); expect(saved.schemaVersion).toBe(7); expect(saved.clips.lists[0].clips).toHaveLength(2);
    expect(L.errors).toEqual([]);
  } finally { await L.close(); }
});
