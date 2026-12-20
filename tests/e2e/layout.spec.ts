import { expect, test, type Page } from "@playwright/test";
import { FIXTURE, canvasPoint, clickOnCanvas, loadVideo, openApp } from "./helpers";

const prefs = (page: Page, k: string) => page.evaluate((key) => localStorage.getItem(key), k);
const box = async (page: Page, sel: string) => (await page.locator(sel).boundingBox())!;

test.describe("yeni düzen: duman testleri (1400x800)", () => {
  test("ana bölgeler görünür, taşma yok, görüntü kullanılabilir boyutta", async ({ page }) => {
    const errors = await openApp(page);
    for (const sel of ["#appbar", "#toolbar", "#viewport", "#transport", "#tlPanel", "#rightPanel", "#cv"]) await expect(page.locator(sel)).toBeVisible();
    await expect(page.locator(".modes [role=tab]")).toHaveText(["Kodla", "Çiz", "Montaj", "İstatistik", "Sun"]);
    await expect(page.locator("#toolbar button.grp")).toHaveCount(5);
    await expect(page.locator(".tabs [role=tab]")).toHaveText(["Özellikler", "Katmanlar", "Kod", "Klipler"]);
    const over = await page.evaluate(() => ({ x: document.documentElement.scrollWidth - window.innerWidth, y: document.documentElement.scrollHeight - window.innerHeight }));
    expect(over.x).toBeLessThanOrEqual(0); expect(over.y).toBeLessThanOrEqual(0);
    expect((await box(page, "#cv")).width).toBeGreaterThan(500);
    expect(errors).toEqual([]);
  });

  test("Montaj ve İstatistik modları doğru sağ sekmeyi açar, Montaj'da çizim kısayolu çalışır", async ({ page }) => {
    const errors = await openApp(page);
    const tab = (n: string) => page.locator(`.tabs [data-tab=${n}]`);
    await page.locator(".modes [data-mode=montage]").click();
    await expect(tab("clips")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("l");
    await expect(page.locator("#toolbar button[data-group=player]")).toHaveAttribute("aria-pressed", "true");
    await page.locator(".modes [data-mode=stats]").click();
    await expect(tab("code")).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#matrixBox")).toBeVisible();
    await page.locator(".modes [data-mode=draw]").click();
    expect(await page.evaluate(() => document.body.dataset.mode)).toBe("draw");
    expect(errors).toEqual([]);
  });

  test("araç grupları: tıkla = son araç, sağ tık ve basılı tut = alt seçenekler, kısayollar grubu günceller", async ({ page }) => {
    await openApp(page);
    const grp = (g: string) => page.locator(`#toolbar button[data-group=${g}]`);
    await page.keyboard.press("l");                                      // spotlight: Oyuncu grubunda
    await expect(grp("player")).toHaveAttribute("aria-pressed", "true");
    await grp("select").click(); await expect(grp("select")).toHaveAttribute("aria-pressed", "true");
    await grp("player").click();                                         // grubun son aracına (spotlight) döner
    await expect(page.locator("#tools button[data-tool=spot]")).toHaveAttribute("aria-pressed", "true");
    await grp("player").click({ button: "right" });
    await expect(page.locator(".flyout button[role^=menuitem]")).toHaveCount(3);
    await page.locator(".flyout button", { hasText: "İsim etiketi" }).click();
    await expect(page.locator("#tools button[data-tool=label]")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".flyout")).toHaveCount(0);
    // basılı tutma
    const b = await box(page, "#toolbar button[data-group=line]");
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.up();
    await expect(page.locator(".flyout button[role^=menuitem]")).toHaveText([/Ok \/ çizgi/, /Bağlantı çizgisi/, /Kalem/, /Yazı/]);
    await page.keyboard.press("Escape"); await expect(page.locator(".flyout")).toHaveCount(0);
    // ölçüm (Faz 2): beş araç ve saha ızgarası eylemi
    await grp("measure").click({ button: "right" });
    await expect(page.locator(".flyout button[role^=menuitem]")).toHaveText([/Mesafe ölçümü/, /Açı ölçümü/, /Alan ölçümü/, /Büyüteç/, /Saha kalibrasyonu/, /Saha ızgarası/]);
    await expect(page.locator(".flyout button:disabled")).toHaveCount(0);
    await page.keyboard.press("Escape");
  });

  test("sağ panel sekmeleri ve yer tutucular", async ({ page }) => {
    await openApp(page);
    await expect(page.locator("#props")).toBeVisible();
    await page.click(".tabs [data-tab=layers]"); await expect(page.locator("#layers")).toBeVisible(); await expect(page.locator("#props")).toBeHidden();
    await page.click(".tabs [data-tab=code]"); await expect(page.locator("#tab-code")).toContainText("Kod düğmeleri");
    await page.click(".tabs [data-tab=clips]"); await expect(page.locator("#tab-clips")).toContainText("Liste");
    await page.click(".tabs [data-tab=props]"); await expect(page.locator("#keyOn")).toBeVisible();
  });

  test("Kodla (v2.5: gerçek mod) / Sun (v2.6: gerçek sunum ekranı); Çiz'e dönünce çizim çalışır, kodla ve sun modunda araç kısayolları kapalı", async ({ page }) => {
    await openApp(page);
    await page.click(".modes [data-mode=code]"); await expect(page.locator("#modeScreen")).toBeHidden(); await expect(page.locator("#codePanel .cbtn")).toHaveCount(10);
    await page.keyboard.press("h"); await expect(page.locator("#tools button[data-tool=ring]")).toHaveAttribute("aria-pressed", "false");
    await page.click(".modes [data-mode=present]"); await expect(page.locator("#pres")).toBeVisible(); await expect(page.locator("#presEmpty")).toBeVisible();
    await page.keyboard.press("h"); await expect(page.locator("#presTools [data-ptool=ring]")).toHaveAttribute("aria-pressed", "true");   // Sun'da h = geçici halka
    await page.click("#presExit"); await expect(page.locator("#pres")).toBeHidden();   // Sun'da üst çubuk gizlidir, çıkış düğmesi ya da X await expect(page.locator("#tools button[data-tool=ring]")).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("h"); await expect(page.locator("#tools button[data-tool=ring]")).toHaveAttribute("aria-pressed", "true");
  });

  test("üst çubuk: geri al/ileri al düğmeleri, Dosya ve Dışa aktar menüleri", async ({ page }) => {
    await openApp(page);
    const n0 = await page.locator("#layers li").count();
    await expect(page.locator(".ab-right [data-act=undo]")).toBeDisabled();
    await page.keyboard.press("h"); await clickOnCanvas(page, [0.2, 0.8]);
    await expect(page.locator("#layers li")).toHaveCount(n0 + 1);
    await page.click(".ab-right [data-act=undo]"); await expect(page.locator("#layers li")).toHaveCount(n0);
    await page.click(".ab-right [data-act=redo]"); await expect(page.locator("#layers li")).toHaveCount(n0 + 1);
    await page.click("#fileMenuBtn"); await expect(page.locator(".flyout button")).toHaveCount(4); await page.keyboard.press("Escape");
    await page.click("#exportMenuBtn");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.locator(".flyout button", { hasText: "Şeffaf PNG" }).click()]);
    expect(dl.suggestedFilename()).toMatch(/\.png$/);
  });

  test("paneller yeniden boyutlanır, gizlenir ve tercih platform deposunda saklanır", async ({ page }) => {
    await openApp(page);
    const w0 = (await box(page, "#rightPanel")).width, h0 = (await box(page, "#tlPanel")).height;
    const s = await box(page, "#splitRight");
    await page.mouse.move(s.x + 3, s.y + s.height / 2); await page.mouse.down(); await page.mouse.move(s.x - 77, s.y + s.height / 2, { steps: 5 }); await page.mouse.up();
    const w1 = (await box(page, "#rightPanel")).width; expect(w1).toBeGreaterThan(w0 + 60);
    const t = await box(page, "#splitTl");
    await page.mouse.move(t.x + t.width / 2, t.y + 3); await page.mouse.down(); await page.mouse.move(t.x + t.width / 2, t.y - 57, { steps: 5 }); await page.mouse.up();
    expect((await box(page, "#tlPanel")).height).toBeGreaterThan(h0 + 40);
    const saved = JSON.parse((await prefs(page, "tac-layout"))!); expect(Math.round(saved.rightW)).toBeCloseTo(w1, -1);
    await page.reload(); await expect(page.locator("#cv")).toBeVisible();
    expect((await box(page, "#rightPanel")).width).toBeCloseTo(w1, -1);              // yeniden yüklemede korunur
    await page.keyboard.press("p"); await expect(page.locator("#rightPanel")).toBeHidden();
    await page.keyboard.press("j"); await expect(page.locator("#tlPanel")).toBeHidden();
    await page.keyboard.press("p"); await page.keyboard.press("j"); await expect(page.locator("#rightPanel")).toBeVisible(); await expect(page.locator("#tlPanel")).toBeVisible();
    await page.locator("#splitRight").dblclick(); expect((await box(page, "#rightPanel")).width).toBeLessThan(w1);      // çift tık: varsayılan
  });

  test("F odak modu: paneller gizlenir, eski menüler gelir, içerik taşınır ve geri döner", async ({ page }) => {
    const errors = await openApp(page);
    await page.keyboard.press("f");
    await expect(page.locator("body")).toHaveClass(/focus/);
    for (const sel of ["#appbar", "#toolbar", "#rightPanel", "#tlPanel"]) await expect(page.locator(sel)).toBeHidden();
    await expect(page.locator("#dockTop .toggle")).toBeVisible();
    await page.keyboard.press("p"); await page.keyboard.press("n"); await page.keyboard.press("m");
    await expect(page.locator("#dockRight")).toHaveAttribute("data-open", "true");
    await expect(page.locator("#rightContent #props")).toBeVisible();                 // Özellikler içeriği eski menüye taşındı
    await expect(page.locator("#tools button[data-tool=ring]")).toBeVisible();
    expect(await prefs(page, "tac-focus")).toBe("1");
    const cb = await box(page, "#cv"); expect(cb.width).toBeGreaterThan(1000);        // görüntü tam ekran
    await page.keyboard.press("h"); await clickOnCanvas(page, [0.3, 0.9]);           // odak modunda çizim çalışır
    await page.keyboard.press("f");
    await expect(page.locator("body")).not.toHaveClass(/focus/);
    await expect(page.locator("#tab-props #props")).toBeVisible(); await expect(page.locator("#appbar")).toBeVisible();
    await expect(page.locator("#layers li")).toHaveCount(14);
    expect(errors).toEqual([]);
  });

  test("video: oynatma kontrolleri, hız, döngü, kare kare, çizim satırları, yakınlaştırma", async ({ page }) => {
    const errors = await openApp(page);
    await expect(page.locator("#vPlay")).toBeDisabled();                               // görüntü modunda kontroller kapalı
    await loadVideo(page);
    await expect(page.locator("#vPlay")).toBeEnabled();
    // hız ve döngü
    await page.click("#vSpeed [data-speed='0.5']");
    expect(await page.evaluate(() => (window as unknown as { __tac: { state: { speed: number } } }).__tac.state.speed)).toBe(0.5);
    await page.click("#vPlay"); await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as unknown as { __tac: { video: HTMLVideoElement } }).__tac.video.playbackRate)).toBe(0.5);
    await page.click("#vPlay");                                                        // durdur
    await page.click("#vSpeed [data-speed='1']");
    await page.click("#vLoop"); await expect(page.locator("#vLoop")).toHaveAttribute("aria-pressed", "true");
    // kare kare
    const tr = await box(page, "#vTrack"); await page.mouse.click(tr.x + tr.width * 0.25, tr.y + tr.height / 2); await page.waitForTimeout(300);
    const f0 = parseInt((await page.textContent("#vFrame"))!.slice(1));
    await page.click("#vNext"); await page.waitForTimeout(300);
    expect(parseInt((await page.textContent("#vFrame"))!.slice(1))).toBe(f0 + 1);
    await page.click("#vPrev"); await page.click("#vPrev"); await page.waitForTimeout(300);
    expect(parseInt((await page.textContent("#vFrame"))!.slice(1))).toBe(f0 - 1);
    // çizim yapınca durak + zaman çizelgesinde çizim satırı ve çubuk
    await page.keyboard.press("h"); await clickOnCanvas(page, [0.4, 0.6]); await clickOnCanvas(page, [0.6, 0.6]);
    await expect(page.locator("#tlRows .tl-row")).toHaveCount(2);
    await expect(page.locator("#tlRows .tl-bar")).toHaveCount(2);
    await expect(page.locator("#vMarkers .mk")).toHaveCount(1);
    await page.keyboard.press("v"); await page.keyboard.press("Escape");
    await page.locator("#tlRows .tl-bar").first().click();                              // çubuğa tıklayınca çizim seçilir
    await expect(page.locator("#tlRows .tl-row.on")).toHaveCount(1);
    // yakınlaştırma: şerit genişler, yatay kaydırma çıkar, Sığdır geri alır
    const w1 = (await box(page, "#vTrack")).width;
    await page.click("#tlZoomIn"); await page.click("#tlZoomIn"); await page.click("#tlZoomIn");
    await page.waitForTimeout(200);
    expect((await box(page, "#vTrack")).width).toBeGreaterThan(w1 * 2.5);
    expect(await page.evaluate(() => { const s = document.getElementById("tlScroll")!; return s.scrollWidth > s.clientWidth; })).toBe(true);
    await page.click("#tlFit"); await page.waitForTimeout(200);
    expect((await box(page, "#vTrack")).width).toBeCloseTo(w1, -1);
    expect(errors).toEqual([]);
  });

  test("video: odak modunda zaman çizelgesi alt menüye taşınır ve iş görür", async ({ page }) => {
    await openApp(page); await loadVideo(page);
    await page.keyboard.press("f");                                                    // video yüklüyken alt menü açık gelir
    await expect(page.locator("#dockBottom #transport")).toBeVisible(); await expect(page.locator("#dockBottom #vTrack")).toBeVisible();
    const tr = await box(page, "#vTrack"); await page.mouse.click(tr.x + tr.width * 0.5, tr.y + tr.height / 2); await page.waitForTimeout(300);
    expect(await page.textContent("#vTime")).toContain("00:02.0");
  });
});

test("minimum ekran 1280x720: hiçbir bölge taşmaz, görüntü ve zaman çizelgesi kullanılabilir", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }); const page = await ctx.newPage();
  await openApp(page); await page.setInputFiles("#file", FIXTURE); await page.waitForFunction(() => document.body.classList.contains("vmode")); await page.waitForTimeout(400);
  const r = await page.evaluate(() => {
    const q = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    const inside = (b: DOMRect) => b.left >= -0.5 && b.top >= -0.5 && b.right <= window.innerWidth + 0.5 && b.bottom <= window.innerHeight + 0.5;
    const ids = ["#appbar", "#toolbar", "#viewport", "#transport", "#tlPanel", "#rightPanel", "#cv", "#vTrack", "#tlEvents"];
    return { ok: ids.map((s) => [s, inside(q(s))]), cv: [q("#cv").width, q("#cv").height], vt: q("#vTrack").height, sx: document.documentElement.scrollWidth - innerWidth, sy: document.documentElement.scrollHeight - innerHeight, tb: [q("#toolbar").bottom, innerHeight] };
  });
  for (const [s, ok] of r.ok) expect(ok, s as string).toBe(true);
  expect(r.sx).toBeLessThanOrEqual(0); expect(r.sy).toBeLessThanOrEqual(0);
  expect(r.cv[0]).toBeGreaterThan(560); expect(r.cv[1]).toBeGreaterThan(300);
  // tüm araç grupları ekranda
  for (const g of ["select", "player", "line", "area", "measure"]) await expect(page.locator(`#toolbar button[data-group=${g}]`)).toBeInViewport();
  await ctx.close();
});
