import { Menu, app, type MenuItemConstructorOptions as Item } from "electron";
import path from "node:path";

export interface MenuHooks {
  send(cmd: string): void;
  openRecent(p: string): void;
  clearRecent(): void;
  showDataFolder(): void;
  about(): void;
  shortcuts(): void;
  updates(): void;
  autoUpdate(): boolean;
  setAutoUpdate(v: boolean): void;
  recents(): string[];
  isDev(): boolean;
}

/**
 * Yerel menü. Renderer'ın kendi klavye kısayolları (Ctrl+S, Ctrl+O, Ctrl+Z, F, P, N, J ...) tek doğruluk kaynağıdır:
 * bu yüzden onlar "registerAccelerator: false" ile yalnızca gösterilir (yazı kutusunda Ctrl+Z bozulmaz, çift tetiklenme olmaz).
 * Yalnızca renderer'da karşılığı olmayan kısayollar (Ctrl+Shift+O, Ctrl+Shift+E) menüde gerçekten kayıtlıdır.
 */
export function buildMenu(h: MenuHooks) {
  const show = (label: string, accelerator: string, cmd: string): Item => ({ label, accelerator, registerAccelerator: false, click: () => h.send(cmd) });
  const real = (label: string, accelerator: string, cmd: string): Item => ({ label, accelerator, click: () => h.send(cmd) });
  const cmd = (label: string, c: string): Item => ({ label, click: () => h.send(c) });
  const rec = h.recents();
  const recent: Item[] = rec.length
    ? [...rec.map<Item>((p) => ({ label: path.basename(p), sublabel: p, click: () => h.openRecent(p) })), { type: "separator" }, { label: "Listeyi temizle", click: h.clearRecent }]
    : [{ label: "(boş)", enabled: false }];
  const mac = process.platform === "darwin";
  const tpl: Item[] = [
    ...(mac ? [{ label: app.name, submenu: [{ role: "about" as const }, { type: "separator" as const }, { role: "hide" as const }, { role: "hideOthers" as const }, { role: "unhide" as const }, { type: "separator" as const }, { role: "quit" as const }] }] : []),
    { label: "Dosya", submenu: [
      real("Görüntü / video aç…", "CmdOrCtrl+Shift+O", "openMedia"),
      show("Proje aç…", "CmdOrCtrl+O", "openProj"),
      { label: "Son açılanlar", submenu: recent },
      { type: "separator" },
      show("Projeyi kaydet", "CmdOrCtrl+S", "saveProj"),
      show("Farklı kaydet…", "CmdOrCtrl+Shift+S", "saveAs"),
      { type: "separator" },
      cmd("PNG olarak dışa aktar (görüntüyle birleşik)…", "expC"),
      cmd("Şeffaf PNG dışa aktar…", "expT"),
      real("Video (MP4) dışa aktar…", "CmdOrCtrl+Shift+E", "exportVideo"),
      { type: "separator" },
      mac ? { role: "close" } : { role: "quit", label: "Çıkış" },
    ] },
    { label: "Düzen", submenu: [
      show("Geri al", "CmdOrCtrl+Z", "undo"),
      show("Yinele", "CmdOrCtrl+Shift+Z", "redo"),
      { type: "separator" },
      { role: "cut", label: "Kes" }, { role: "copy", label: "Kopyala" }, { role: "paste", label: "Yapıştır" },
      { type: "separator" },
      show("Seçileni çoğalt", "CmdOrCtrl+D", "duplicate"),
    ] },
    { label: "Görünüm", submenu: [
      show("Odak modu", "F", "focus"),
      show("Araç çubuğu", "N", "togToolbar"),
      show("Sağ panel", "P", "togRight"),
      show("Zaman çizelgesi", "J", "togTl"),
      { type: "separator" },
      { role: "zoomIn", label: "Yakınlaştır" }, { role: "zoomOut", label: "Uzaklaştır" }, { role: "resetZoom", label: "Gerçek boyut" },
      { type: "separator" },
      { role: "togglefullscreen", label: "Tam ekran" },
      ...(h.isDev() ? [{ type: "separator" as const }, { role: "toggleDevTools" as const, label: "Geliştirici araçları" }] : []),
    ] },
    { label: "Yardım", submenu: [
      { label: "Klavye kısayolları", click: h.shortcuts },
      { label: "Kullanıcı veri klasörünü aç", click: h.showDataFolder },
      { label: "Güncellemeleri denetle…", click: h.updates },
      { label: "Güncellemeleri otomatik denetle ve indir", type: "checkbox", checked: h.autoUpdate(), click: (m) => h.setAutoUpdate(m.checked) },
      { type: "separator" },
      { label: "Taktik Alan Çizici hakkında", click: h.about },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}
