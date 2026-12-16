import type { Obj, Teams } from "../core/types";
import type { CalibData } from "../core/calib";
import type { CodeState } from "../code/model";
import type { ClipState } from "../clips/model";

export const APP_ID = "taktik-alan-cizici";
/** Dosya şeması sürümü. 2: görüntü projesi, 3: video + duraklar (v2.0), 4: aralık çizimleri + anahtar kareler (v2.2), 5: saha kalibrasyonu + ölçüm çizimleri (v2.4), 6: kodlama: düğme şablonu, etiketler, kadro, olaylar (v2.5), 7: klipler ve oynatma listeleri (v2.6). Alanı olmayan eski dosyalar şema 2/3 sayılır ve açılırken yükseltilir. */
export const SCHEMA_VERSION = 7;

export interface StopData { t: number; hold: number; anim: boolean; objects: Obj[] }
export interface ImageProject { app: typeof APP_ID; v: 2; schemaVersion: number; W: number; H: number; image: string | null; teams: Teams; objects: Obj[]; seq: number; sens: number; calib?: CalibData; code?: CodeState }
export interface VideoProject { app: typeof APP_ID; v: 3; schemaVersion: number; mode: "video"; range?: Obj[]; calib?: CalibData; code?: CodeState; clips?: ClipState; videoName: string; W: number; H: number; teams: Teams; seq: number; sens: number; stops: StopData[] }
export type ProjectFile = (Partial<ImageProject> & { mode?: undefined; app: string }) | (Partial<VideoProject> & { mode: "video"; app: string });

export const serializeImageProject = (p: Omit<ImageProject, "app" | "v" | "schemaVersion">): string => JSON.stringify({ app: APP_ID, v: 2, schemaVersion: SCHEMA_VERSION, ...p });
export const serializeVideoProject = (p: Omit<VideoProject, "app" | "v" | "mode" | "schemaVersion">): string => JSON.stringify({ app: APP_ID, v: 3, schemaVersion: SCHEMA_VERSION, mode: "video", ...p });

/** Proje dosyasını çözer ve güncel şemaya yükseltir. Taktik Alan Çizici dosyası değilse "not-project", daha yeni bir sürümden geliyorsa "newer-version" hatası fırlatır. */
export function parseProject(text: string): ProjectFile {
  const d = JSON.parse(text);
  if (!d || d.app !== APP_ID) throw new Error("not-project");
  return migrateProject(d);
}
export function migrateProject(d: Record<string, unknown>): ProjectFile {
  const legacy = d.mode === "video" ? 3 : 2;
  const sv = typeof d.schemaVersion === "number" ? d.schemaVersion : legacy;
  if (sv > SCHEMA_VERSION) throw new Error("newer-version");
  if (d.mode === "video") { if (!Array.isArray(d.range)) d.range = []; if (!Array.isArray(d.stops)) d.stops = []; }
  else if (!Array.isArray(d.objects)) d.objects = [];
  d.schemaVersion = SCHEMA_VERSION;
  return d as unknown as ProjectFile;
}
