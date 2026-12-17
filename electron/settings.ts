import fs from "node:fs";
import path from "node:path";

interface Bounds { x?: number; y?: number; width: number; height: number; maximized?: boolean }
interface Data { recent: string[]; dirs: Record<string, string>; bounds: Bounds | null; autoUpdate: boolean }

/** userData altında iki küçük JSON: settings.json (uygulama ayarları) ve prefs.json (arayüz tercihleri). */
export class Settings {
  private file: string; private prefsFile: string; private d: Data; private p: Record<string, string> = {}; private t: NodeJS.Timeout | null = null;
  constructor(dir: string) {
    fs.mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, "settings.json"); this.prefsFile = path.join(dir, "prefs.json");
    this.d = { recent: [], dirs: {}, bounds: null, autoUpdate: false, ...this.read(this.file, {}) };
    this.p = this.read(this.prefsFile, {});
  }
  private read<T>(f: string, fb: T): T { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (_) { return fb; } }
  private flush() {
    if (this.t) clearTimeout(this.t);
    this.t = setTimeout(() => {
      try { fs.writeFileSync(this.file, JSON.stringify(this.d, null, 1)); fs.writeFileSync(this.prefsFile, JSON.stringify(this.p)); } catch (_) { /* disk dolu / izin yok */ }
    }, 250);
  }
  flushNow() { if (this.t) clearTimeout(this.t); try { fs.writeFileSync(this.file, JSON.stringify(this.d, null, 1)); fs.writeFileSync(this.prefsFile, JSON.stringify(this.p)); } catch (_) { /* yok say */ } }
  prefs() { return this.p; }
  setPref(k: string, v: string) { this.p[k] = v; this.flush(); }
  get(k: string): string | null { return this.d.dirs[k] || null; }
  set(k: string, v: string) { this.d.dirs[k] = v; this.flush(); }
  recents(): string[] { return this.d.recent.filter((p) => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } }); }
  addRecent(p: string) { this.d.recent = [p, ...this.d.recent.filter((x) => x !== p)].slice(0, 10); this.flush(); }
  clearRecent() { this.d.recent = []; this.flush(); }
  bounds(): Bounds | null { return this.d.bounds; }
  setBounds(b: Bounds) { this.d.bounds = b; this.flush(); }
  autoUpdate(): boolean { return this.d.autoUpdate === true; }
  setAutoUpdate(v: boolean) { this.d.autoUpdate = v; this.flush(); }
}
