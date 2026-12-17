import { dialog, type BrowserWindow } from "electron";
import type { Settings } from "./settings";

/**
 * Otomatik güncelleme (electron-updater, kaynak: GitHub Releases, electron-builder.yml → publish).
 * VARSAYILAN KAPALI: Yardım menüsündeki "Güncellemeleri otomatik denetle ve indir" işaretlenince
 * (userData/settings.json → "autoUpdate": true) açılır. Kapalıyken hiçbir ağ isteği yapılmaz.
 * Paketlenmemiş (geliştirme) çalıştırmada güncelleme denetlenmez.
 */

/** Yalnızca GitHub Releases'in kullandığı HTTPS adresleri. */
export function isUpdateHost(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === "github.com" || u.hostname === "api.github.com" || u.hostname.endsWith(".githubusercontent.com"));
  } catch (_) { return false; }
}

let wired = false;
async function updater() {
  const { autoUpdater } = await import("electron-updater");
  if (!wired) {
    wired = true;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on("error", () => { /* sessiz: çevrimdışı olabilir */ });
  }
  return autoUpdater;
}

export function setupUpdater(settings: Settings, _win: () => BrowserWindow | null) {
  if (!settings.autoUpdate()) return;
  void updater().then((u) => u.checkForUpdates()).catch(() => {});
}

/** Yardım → Güncellemeleri denetle…: elle denetim (yalnızca ayar açıksa ağa çıkar). */
export async function checkForUpdates(settings: Settings, win: BrowserWindow | null, current: string) {
  const box = (message: string, detail?: string) => { const o = { type: "info" as const, title: "Güncellemeler", message, detail, buttons: ["Tamam"] }; return win ? dialog.showMessageBox(win, o) : dialog.showMessageBox(o); };
  if (!settings.autoUpdate()) { await box("Otomatik güncelleme kapalı.", "Yardım menüsünden “Güncellemeleri otomatik denetle ve indir” seçeneğini işaretleyerek açabilirsin. Yeni sürümleri GitHub Releases sayfasından elle de indirebilirsin."); return; }
  try {
    const r = await (await updater()).checkForUpdates();
    const v = r?.updateInfo?.version;
    await (v && v !== current ? box(`Yeni sürüm bulundu: ${v}`, "İndirme arka planda başlar; uygulamayı kapatınca kurulur.") : box("Uygulama güncel.", `Sürüm ${current}`));
  } catch (e) { await box("Güncelleme denetlenemedi.", String((e as Error)?.message ?? e).slice(0, 300)); }
}
