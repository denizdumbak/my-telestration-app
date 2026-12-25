import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openApp } from "./helpers";

const FIX30 = path.resolve(process.cwd(), "tests/fixtures/pitch30.mp4");
test.setTimeout(60_000); test.use({ actionTimeout: 8000 });
const HEAD = "game,period,minute,second,type,outcome_type,team,player,x,y";
// 1. devre başlangıcı video 2 sn; H topsuz: S, 1:08-1:14 (maç saati) -> video 70-76 sn. Fixture 30 sn olduğu için kırpma da denenir.
const rows = [HEAD, "m,FirstHalf,0,1,Pass,Successful,H,a,20,50", "m,FirstHalf,0,4,Pass,Successful,H,b,30,50", "m,FirstHalf,0,7,BallRecovery,Successful,S,d,70,50", "m,FirstHalf,0,12,Pass,Successful,S,e,75,40",
  "m,FirstHalf,0,15,Pass,Successful,S,f,80,40", "m,FirstHalf,0,20,Tackle,Successful,H,g,15,40", "m,FirstHalf,0,24,Pass,Successful,H,h,25,40", "m,FirstHalf,0,27,Pass,Successful,H,i,40,40"].join("\n");

test("otomatik kodlama: olay CSV'si -> önizleme -> Kodla olayları (toplu/topsuz + bölge etiketi)", async ({ page }: { page: Page }) => {
  const errors = await openApp(page);
  await page.setInputFiles("#file", FIX30); await page.waitForFunction(() => document.body.classList.contains("vmode"), null, { timeout: 15_000 });
  await page.click(".modes [data-mode=code]");
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "auto-")), "events.csv"); fs.writeFileSync(f, rows);
  await page.locator('details[data-sec=auto] summary').click();
  await page.setInputFiles("#autoFile", f);
  await expect(page.locator("#autoTeam")).toBeVisible();
  await page.selectOption("#autoTeam", "H");
  await page.fill("#autoOff1", "1"); await page.locator("#autoOff1").dispatchEvent("change");
  await page.click("#autoRun");
  await expect(page.locator("#autoSum")).toContainText("klip");
  const n = await page.locator("#autoList li").count(); expect(n).toBeGreaterThanOrEqual(2);
  await page.click("#autoApply");
  const evs = await page.evaluate(() => (window as unknown as { __tac: { code: { st: { events: { cat: string; t0: number; t1: number; tags: string[] }[] } } } }).__tac.code.st.events);
  expect(evs.length).toBe(n);
  expect(evs.some((e) => e.cat === "topsuz-oyun" && e.tags[0] === "1. bölge")).toBe(true);   // S konumu H'ye göre 30,25,20 -> 1. bölge
  expect(evs.every((e) => e.t1 <= 30.01 && e.t0 >= 0)).toBe(true);
  await expect(page.locator('.ev-row[data-cat=topsuz-oyun] .ev-bar').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("otomatik kodlama: kaydedilmiş maç sayfası (.html) yüklenir, maç adı/tarih görünür; verisiz sayfada hata", async ({ page }: { page: Page }) => {
  const errors = await openApp(page);
  await page.setInputFiles("#file", FIX30); await page.waitForFunction(() => document.body.classList.contains("vmode"), null, { timeout: 15_000 });
  await page.click(".modes [data-mode=code]"); await page.locator("details[data-sec=auto] summary").click();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "auto-"));
  const ev = (id: number, min: number, sec: number, team: number, x: number) => `{"id":${id},"minute":${min},"second":${sec},"teamId":${team},"x":${x},"y":50,"period":{"value":1,"displayName":"FirstHalf"},"type":{"value":1,"displayName":"Pass"},"outcomeType":{"value":1,"displayName":"Successful"}}`;
  const html = `<html><script>args = {matchCentreData: {"home":{"teamId":1,"name":"Hull City"},"away":{"teamId":2,"name":"Tottenham"},"startDate":"2026-08-15T00:00:00","ftScore":"0 : 2","events":[${ev(1, 0, 1, 1, 20)},${ev(2, 0, 6, 2, 70)},${ev(3, 0, 12, 2, 75)},${ev(4, 0, 18, 1, 30)}]}};</script></html>`;
  const bad = path.join(dir, "bad.html"); fs.writeFileSync(bad, "<html>Just a moment...</html>");
  await page.setInputFiles("#autoFile", bad); await expect(page.locator("#autoMatch")).toHaveCount(0);
  const good = path.join(dir, "match.html"); fs.writeFileSync(good, html);
  await page.setInputFiles("#autoFile", good);
  await expect(page.locator("#autoMatch")).toHaveText(/Hull City - Tottenham · 0 : 2 · 2026-08-15/);
  await page.selectOption("#autoTeam", "Hull City");
  await expect(page.locator("#autoMissing")).toContainText("1. devre işaretlenmedi");   // varsayılan: işaretlenmedi, 0 sayılmaz
  await page.click("#autoRun"); await expect(page.locator("#autoSum")).toContainText("0 klip"); await expect(page.locator("#autoSum")).toContainText("işaretlenmediği için eklenmedi");
  await page.fill("#autoOff1", "1"); await page.locator("#autoOff1").dispatchEvent("change"); await page.click("#autoRun");
  await expect(page.locator("#autoSum")).toContainText("1. devre");
  const evCount = () => page.evaluate(() => (window as unknown as { __tac: { code: { st: { events: unknown[] } } } }).__tac.code.st.events.length);
  await page.click("#autoApply"); const n1 = await evCount(); expect(n1).toBeGreaterThan(0);
  await page.click("#autoRun"); await page.click("#autoApply"); expect(await evCount()).toBe(n1);        // yeniden eklemede kopya yok
  await page.click("#autoClear"); expect(await evCount()).toBe(0);
  expect(errors).toEqual([]);
});
