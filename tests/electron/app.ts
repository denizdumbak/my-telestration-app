import { _electron, expect, type ElectronApplication, type Page } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const FIXTURE = path.resolve(process.cwd(), "tests/fixtures/pitch.mp4");
export interface Launched { app: ElectronApplication; page: Page; userData: string; errors: string[]; close(): Promise<void> }

/** Uygulamayı yalıtılmış bir userData ile açar. TAC_ELECTRON_EXE verilirse paketlenmiş uygulama (AppImage vb.) çalıştırılır. */
export async function launch(opts: { userData?: string; extraArgs?: string[] } = {}): Promise<Launched> {
  // Konteynerde (GPU'suz, Xvfb) pencere ara sıra ilk açılışta boş kalır: açılış doğrulanamazsa uygulama kapatılıp aynı userData ile yeniden denenir (en çok 3 kez).
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const l = await launchOnce(opts).catch((e) => { lastErr = e; return null; });
    if (l) return l;
  }
  throw lastErr;
}
async function launchOnce(opts: { userData?: string; extraArgs?: string[] }): Promise<Launched> {
  const userData = opts.userData || fs.mkdtempSync(path.join(os.tmpdir(), "tac-ud-"));
  const exe = process.env.TAC_ELECTRON_EXE;
  const common = ["--no-sandbox", "--disable-gpu", `--user-data-dir=${userData}`, ...(opts.extraArgs || [])];   // --no-sandbox: yalnızca konteynerde SUID sandbox yok; webPreferences.sandbox yine true
  const app = await _electron.launch({
    ...(exe ? { executablePath: exe, args: common } : { args: [".", ...common] }),
    env: { ...process.env, APPIMAGE_EXTRACT_AND_RUN: "1", TAC_DEVTOOLS: "0" } as Record<string, string>,
  });
  try {
    // "Kaydedilmemiş değişiklikler" sorusu testlerde kapanışı kilitlemesin: "Kapat" seçilir
    await app.evaluate(({ dialog }) => { (dialog as unknown as { showMessageBoxSync: () => number }).showMessageBoxSync = () => 0; });
    const page = await app.firstWindow();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await expect(page.locator("#cv")).toBeVisible({ timeout: 20_000 });
    return { app, page, userData, errors, close: async () => { await app.close().catch(() => {}); } };
  } catch (e) { await app.close().catch(() => {}); throw e; }
}
/** Yerel diyalogları sahte yanıtlarla değiştirir (gerçek diyalog otomatikleştirilemez). */
export async function stubDialogs(app: ElectronApplication, cfg: { open?: string[]; save?: string[] }) {
  await app.evaluate(({ dialog }, c) => {
    const g = globalThis as unknown as { __open: string[]; __save: string[]; __saveCalls: number };
    g.__open = [...(c.open || [])]; g.__save = [...(c.save || [])]; g.__saveCalls = 0;
    dialog.showOpenDialog = (async () => { const p = g.__open.shift(); return p ? { canceled: false, filePaths: [p] } : { canceled: true, filePaths: [] }; }) as never;
    dialog.showSaveDialog = (async () => { g.__saveCalls++; const p = g.__save.shift(); return p ? { canceled: false, filePath: p } : { canceled: true, filePath: "" }; }) as never;
  }, cfg);
}
export const saveCalls = (app: ElectronApplication) => app.evaluate(() => (globalThis as unknown as { __saveCalls: number }).__saveCalls);
export const menuCmd = (app: ElectronApplication, label: string) => app.evaluate(({ Menu }, l) => {
  const find = (items: Electron.MenuItem[]): Electron.MenuItem | null => { for (const it of items) { if (it.label === l) return it; if (it.submenu) { const r = find(it.submenu.items); if (r) return r; } } return null; };
  const it = find(Menu.getApplicationMenu()!.items); if (!it) throw new Error("menü yok: " + l); it.click(); return true;
}, label);
export const tac = (page: Page) => page.evaluate(() => { const t = (window as unknown as { __tac: { state: { objects: unknown[]; videoMode: boolean; projFile: string; dirty: boolean; stops: unknown[] } } }).__tac; return { n: t.state.objects.length, videoMode: t.state.videoMode, projFile: t.state.projFile, dirty: t.state.dirty, stops: t.state.stops.length }; });
