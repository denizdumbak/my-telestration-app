import { app, BrowserWindow, dialog, ipcMain, protocol, screen, session, shell, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from "electron";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import type { OpenedPayload } from "./bridge-types";
import { IMAGE_MIME, MAX_IMAGE_BYTES, MAX_PROJECT_BYTES, isFile, kindOf, safeFileName, withExt, writeAtomic } from "./files";
import { buildMenu, type MenuHooks } from "./menu";
import { Settings } from "./settings";
import { setupUpdater, checkForUpdates, isUpdateHost } from "./updater";

const ORIGIN = "tac://app";
const RENDERER_DIR = path.join(__dirname, "renderer");
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "media-src 'self' blob:", "font-src 'self' data:", "connect-src 'self' blob:", "worker-src 'self' blob:",
  "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join("; ");

protocol.registerSchemesAsPrivileged([{ scheme: "tac", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: false } }]);

let settings: Settings;
let win: BrowserWindow | null = null;
let rendererReady = false;
const pendingOpen: OpenedPayload[] = [];
const pendingPaths: string[] = [];
/** Renderer'ın okuyabileceği yollar: yalnızca kullanıcının seçtiği/bıraktığı/açtığı dosyalar. */
const allowedWrite = new Set<string>();
const mediaTokens = new Map<string, string>();
const exports = new Map<string, { fd: number; tmp: string; target: string; owner: number }>();

/** IPC yalnızca uygulamanın kendi sayfasından kabul edilir. */
function trusted(e: IpcMainEvent | IpcMainInvokeEvent): boolean {
  const url = e.senderFrame?.url || "";
  return url.startsWith(ORIGIN + "/") && win !== null && e.sender === win.webContents;
}
function guard<T>(fn: (e: IpcMainInvokeEvent, ...a: any[]) => T) {
  return (e: IpcMainInvokeEvent, ...a: any[]) => { if (!trusted(e)) throw new Error("Güvenilmeyen kaynak"); return fn(e, ...a); };
}

// ---------- dosya açma ----------
function describe(p: string): OpenedPayload | null {
  if (!isFile(p)) return null;
  const k = kindOf(p), name = path.basename(p), size = fs.statSync(p).size;
  if (k === "project") {
    if (size > MAX_PROJECT_BYTES) throw new Error("Proje dosyası çok büyük");
    allowedWrite.add(p); settings.addRecent(p); rebuildMenu();
    return { kind: "project", name, path: p, text: fs.readFileSync(p, "utf8") };
  }
  if (k === "video") {
    const token = crypto.randomUUID(); mediaTokens.set(token, p);
    settings.addRecent(p); rebuildMenu();
    return { kind: "video", name, url: `${ORIGIN}/__media/${token}/${encodeURIComponent(name)}` };
  }
  if (k === "image") {
    if (size > MAX_IMAGE_BYTES) throw new Error("Görüntü çok büyük");
    settings.addRecent(p); rebuildMenu();
    return { kind: "image", name, mime: IMAGE_MIME[path.extname(p).toLowerCase()], bytes: new Uint8Array(fs.readFileSync(p)) };
  }
  return null;
}
function deliver(p: string) {
  let item: OpenedPayload | null = null;
  try { item = describe(p); } catch (e) { dialog.showErrorBox("Dosya açılamadı", (e as Error).message); }
  if (!item) return;
  if (win && rendererReady) { win.webContents.send("app:open", item); if (win.isMinimized()) win.restore(); win.focus(); }
  else pendingOpen.push(item);
}
function openPath(p: string) {
  if (!win && app.isReady()) createWindow();
  deliver(p);
}
const MEDIA_FILTERS = [
  { name: "Video, görüntü ve projeler", extensions: ["mp4", "m4v", "mov", "webm", "png", "jpg", "jpeg", "webp", "gif", "bmp", "tac", "json"] },
  { name: "Video", extensions: ["mp4", "m4v", "mov", "webm"] }, { name: "Görüntü", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp"] },
];
const PROJECT_FILTERS = [{ name: "Taktik Alan Çizici projesi", extensions: ["tac", "json"] }];

async function pick(filters: Electron.FileFilter[], title: string): Promise<string | null> {
  const r = await dialog.showOpenDialog(win!, { title, filters, properties: ["openFile"], defaultPath: settings.get("lastDir") || undefined });
  if (r.canceled || !r.filePaths[0]) return null;
  settings.set("lastDir", path.dirname(r.filePaths[0]));
  return r.filePaths[0];
}

function registerIpc() {
  ipcMain.on("prefs:all", (e) => { e.returnValue = trusted(e) ? settings.prefs() : {}; });
  ipcMain.on("app:version", (e) => { e.returnValue = app.getVersion(); });
  ipcMain.on("prefs:set", (e, k: unknown, v: unknown) => { if (trusted(e) && typeof k === "string" && typeof v === "string" && k.length < 100 && v.length < 100_000) settings.setPref(k, v); });
  ipcMain.on("app:renderer-ready", (e) => {
    if (!trusted(e)) return;
    rendererReady = true;
    pendingOpen.splice(0).forEach((it) => win!.webContents.send("app:open", it));
    pendingPaths.splice(0).forEach(deliver);
  });

  ipcMain.handle("project:open", guard(async () => { const p = await pick(PROJECT_FILTERS, "Proje aç"); return p ? describe(p) : null; }));
  ipcMain.handle("media:open", guard(async () => { const p = await pick(MEDIA_FILTERS, "Görüntü, video ya da proje aç"); return p ? describe(p) : null; }));
  ipcMain.handle("media:from-path", guard((_e, p: unknown) => (typeof p === "string" && path.isAbsolute(p) ? describe(p) : null)));

  ipcMain.handle("project:save", guard(async (_e, req: { text: string; suggestedName: string; path: string | null }) => {
    if (typeof req?.text !== "string" || req.text.length > MAX_PROJECT_BYTES) throw new Error("Geçersiz proje verisi");
    let target = req.path && allowedWrite.has(req.path) ? req.path : null;
    if (!target) {
      const dir = settings.get("lastProjectDir") || settings.get("lastDir") || app.getPath("documents");
      const r = await dialog.showSaveDialog(win!, { title: "Projeyi kaydet", defaultPath: path.join(dir, withExt(safeFileName(req.suggestedName, "telestrasyon_proje"), ".tac")), filters: PROJECT_FILTERS });
      if (r.canceled || !r.filePath) return null;
      target = r.filePath; if (!path.extname(target)) target += ".tac";
      settings.set("lastProjectDir", path.dirname(target));
    }
    writeAtomic(target, req.text);
    allowedWrite.add(target); settings.addRecent(target); rebuildMenu();
    return { name: path.basename(target), path: target };
  }));

  // Sunum: ikinci ekran varsa pencere oraya taşınıp tam ekran yapılır, yoksa bulunduğu ekranda tam ekran olur
  let prevBounds: Electron.Rectangle | null = null, prevFull = false;
  ipcMain.handle("present:enter", guard(() => {
    if (!win) return { second: false, screens: 1 };
    const all = screen.getAllDisplays(), cur = screen.getDisplayMatching(win.getBounds());
    const other = all.find((d) => d.id !== cur.id);
    if (!prevBounds) { prevBounds = win.getBounds(); prevFull = win.isFullScreen(); }
    if (other) { if (win.isFullScreen()) win.setFullScreen(false); win.setBounds(other.bounds); }
    win.setFullScreen(true);
    return { second: !!other, screens: all.length };
  }));
  ipcMain.handle("present:exit", guard(() => {
    if (!win) return;
    win.setFullScreen(prevFull);
    if (prevBounds && !prevFull) win.setBounds(prevBounds);
    prevBounds = null;
  }));
  ipcMain.handle("export:begin", guard(async (e, filename: string) => {
    const dir = settings.get("exportDir") || app.getPath("videos");
    const ext = path.extname(String(filename)).slice(1).toLowerCase();
    const r = await dialog.showSaveDialog(win!, { title: "Dışa aktar", defaultPath: path.join(dir, safeFileName(filename)), filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : [] });
    if (r.canceled || !r.filePath) return null;
    settings.set("exportDir", path.dirname(r.filePath));
    const id = crypto.randomUUID(), tmp = r.filePath + ".part";
    exports.set(id, { fd: fs.openSync(tmp, "w"), tmp, target: r.filePath, owner: e.sender.id });
    return { id, path: r.filePath };
  }));
  const getExport = (e: IpcMainInvokeEvent, id: unknown) => { const x = typeof id === "string" ? exports.get(id) : undefined; if (!x || x.owner !== e.sender.id) throw new Error("Geçersiz dışa aktarma"); return x; };
  ipcMain.handle("export:chunk", guard((e, id: unknown, data: unknown, position: unknown) => {
    const x = getExport(e, id);
    if (!(data instanceof Uint8Array) || data.byteLength > 64 * 1024 * 1024) throw new Error("Geçersiz veri");
    if (typeof position === "number" && Number.isSafeInteger(position) && position >= 0) fs.writeSync(x.fd, data, 0, data.byteLength, position);
    else fs.writeSync(x.fd, data);
  }));
  ipcMain.handle("export:end", guard((e, id: unknown) => {
    const x = getExport(e, id); fs.closeSync(x.fd); fs.renameSync(x.tmp, x.target); exports.delete(id as string);
    return { path: x.target };
  }));
  ipcMain.handle("export:abort", guard((e, id: unknown) => {
    const x = getExport(e, id); try { fs.closeSync(x.fd); fs.unlinkSync(x.tmp); } catch (_) { /* yok say */ } exports.delete(id as string);
  }));
}

// ---------- tac:// protokolü: paket dosyaları + diskten akan medya ----------
const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".woff": "font/woff", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
const MEDIA_MIME: Record<string, string> = { ".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".ogv": "video/ogg" };
/** Diskten akıtır, Range (video arama) destekler; dosyayı belleğe okumaz. */
function serveFile(file: string, range: string | null): Response {
  const size = fs.statSync(file).size;
  const type = MEDIA_MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
  const base = { "Content-Type": type, "Accept-Ranges": "bytes" };
  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  let start = 0, end = size - 1, status = 200;
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = Number(m[1]); end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1; }
    else { start = Math.max(0, size - Number(m[2])); }
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${size}` } });
    status = 206;
  }
  if (size === 0) return new Response(null, { status: 200, headers: { ...base, "Content-Length": "0" } });
  const body = Readable.toWeb(fs.createReadStream(file, { start, end })) as unknown as ReadableStream;
  const headers: Record<string, string> = { ...base, "Content-Length": String(end - start + 1) };
  if (status === 206) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  return new Response(body, { status, headers });
}
function registerProtocol() {
  protocol.handle("tac", async (req) => {
    const u = new URL(req.url);
    if (u.host !== "app") return new Response("Yok", { status: 404 });
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts[0] === "__media") {
      const file = mediaTokens.get(parts[1] || "");
      if (!file || !isFile(file)) return new Response("Yok", { status: 404 });
      return serveFile(file, req.headers.get("range"));
    }
    const rel = decodeURIComponent(u.pathname === "/" ? "/index.html" : u.pathname);
    const full = path.normalize(path.join(RENDERER_DIR, rel));
    if (full !== RENDERER_DIR && !full.startsWith(RENDERER_DIR + path.sep)) return new Response("Yasak", { status: 403 });
    if (!isFile(full)) return new Response("Yok", { status: 404 });
    return new Response(fs.readFileSync(full), { headers: { "Content-Type": MIME[path.extname(full)] || "application/octet-stream", "Content-Security-Policy": CSP, "X-Content-Type-Options": "nosniff" } });
  });
}

function hardenSession() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  // Uzak içerik yüklenmez: yalnızca tac:// ve blob/data/devtools
  // İstisna: güncelleme AÇIKSA ana sürecin (sayfa dışı) GitHub Releases istekleri; sayfanın kendisi hiçbir dış ağa çıkamaz.
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(tac|blob|data|devtools|chrome-extension):/i.test(d.url) && !(!d.webContents && settings.autoUpdate() && isUpdateHost(d.url)) }));
}

// ---------- pencere ----------
const hooks: MenuHooks = {
  send: (cmd) => win?.webContents.send("menu:command", cmd),
  openRecent: (p) => openPath(p),
  clearRecent: () => { settings.clearRecent(); rebuildMenu(); },
  showDataFolder: () => void shell.openPath(app.getPath("userData")),
  about: () => void dialog.showMessageBox(win!, { type: "info", title: "Taktik Alan Çizici", message: "Taktik Alan Çizici " + app.getVersion(), detail: `Electron ${process.versions.electron} · Chromium ${process.versions.chrome}\nProje uzantısı: .tac`, buttons: ["Tamam"] }),
  shortcuts: () => void dialog.showMessageBox(win!, { type: "info", title: "Klavye kısayolları", message: "Klavye kısayolları", buttons: ["Tamam"], detail:
    "Ctrl+O proje aç · Ctrl+S kaydet · Ctrl+Shift+S farklı kaydet\nCtrl+Shift+O görüntü/video aç · Ctrl+Shift+E MP4 dışa aktar\nCtrl+Z geri al · Ctrl+Y yinele · Ctrl+D çoğalt · Ctrl+A tümünü seç\nF odak modu · N araç çubuğu · P sağ panel · J zaman çizelgesi\nBoşluk oynat/durdur · ←/→ kare kare (Shift = 10 kare)\nR durak/aralık · I anahtar kare ekle · [ ] oynatma hızı\nG görüş · L spotlight · Esc seçimi bırak" }),
  updates: () => void checkForUpdates(settings, win, app.getVersion()),
  autoUpdate: () => settings.autoUpdate(),
  setAutoUpdate: (v) => { settings.setAutoUpdate(v); settings.flushNow(); if (v) setupUpdater(settings, () => win); },
  recents: () => settings.recents(),
  isDev: () => !app.isPackaged || process.env.TAC_DEVTOOLS === "1",
};
function rebuildMenu() { buildMenu(hooks); }

function createWindow() {
  rendererReady = false;
  const b = settings.bounds();
  win = new BrowserWindow({
    width: b?.width || 1440, height: b?.height || 860, x: b?.x, y: b?.y, minWidth: 960, minHeight: 600,
    backgroundColor: "#17181b", title: "Taktik Alan Çizici", show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, allowRunningInsecureContent: false, preload: path.join(__dirname, "preload.cjs"), spellcheck: false, autoplayPolicy: "no-user-gesture-required" },
  });
  if (b?.maximized) win.maximize();
  win.once("ready-to-show", () => win!.show());
  const wc: WebContents = win.webContents;
  wc.setWindowOpenHandler(() => ({ action: "deny" }));
  wc.on("will-navigate", (e, url) => { if (!url.startsWith(ORIGIN + "/")) e.preventDefault(); });
  wc.on("will-attach-webview", (e) => e.preventDefault());
  // Kaydedilmemiş değişiklik varken kapanırken sor
  wc.on("will-prevent-unload", (e) => {
    const r = dialog.showMessageBoxSync(win!, { type: "warning", buttons: ["Kapat", "Vazgeç"], defaultId: 1, cancelId: 1, title: "Kaydedilmemiş değişiklikler", message: "Kaydedilmemiş değişiklikler var. Yine de kapatılsın mı?" });
    if (r === 0) e.preventDefault();
  });
  win.on("close", () => { if (win) settings.setBounds({ ...win.getNormalBounds(), maximized: win.isMaximized() }); });
  win.on("closed", () => { win = null; rendererReady = false; });
  void win.loadURL(ORIGIN + "/index.html");
}

// ---------- yaşam döngüsü ----------
const lock = app.requestSingleInstanceLock();
if (!lock) app.quit();
else {
  app.on("second-instance", (_e, argv) => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
    argv.slice(1).filter((a) => !a.startsWith("-")).forEach((a) => { if (kindOf(a)) openPath(path.resolve(a)); });
  });
  app.on("open-file", (e, p) => { e.preventDefault(); if (app.isReady() && win) openPath(p); else pendingPaths.push(p); });  // macOS
  app.on("window-all-closed", () => { settings?.flushNow(); if (process.platform !== "darwin") app.quit(); });
  app.on("activate", () => { if (!win && app.isReady()) createWindow(); });

  void app.whenReady().then(() => {
    settings = new Settings(app.getPath("userData"));
    registerProtocol(); hardenSession(); registerIpc(); rebuildMenu(); createWindow();
    // Komut satırı / dosya ilişkisi ile açılış
    const args = process.argv.slice(app.isPackaged ? 1 : 2).filter((a) => !a.startsWith("-"));
    args.forEach((a) => { if (kindOf(a) && isFile(a)) pendingPaths.push(path.resolve(a)); });
    setupUpdater(settings, () => win);
  });
}
