import type { BrowserWindow } from "electron";
import type { Settings } from "./settings";

/**
 * Otomatik güncelleme altyapısı (electron-updater). VARSAYILAN KAPALI.
 * Açmak için userData/settings.json içinde "autoUpdate": true yapılır ve paket GitHub Releases'e yayınlanır
 * (electron-builder.yml publish: github, owner/repo). GitHub bağlantısı kurulana kadar hiçbir ağ isteği yapılmaz.
 */
export function setupUpdater(settings: Settings, _win: () => BrowserWindow | null) {
  if (!settings.autoUpdate()) return;
  void import("electron-updater").then(({ autoUpdater }) => {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on("error", () => { /* sessiz: çevrimdışı olabilir */ });
    void autoUpdater.checkForUpdates().catch(() => {});
  }).catch(() => {});
}
