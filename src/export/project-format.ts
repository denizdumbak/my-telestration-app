import type { Obj, Teams } from "../core/types";

export const APP_ID = "taktik-alan-cizici";

export interface StopData { t: number; hold: number; anim: boolean; objects: Obj[] }
export interface ImageProject { app: typeof APP_ID; v: 2; W: number; H: number; image: string | null; teams: Teams; objects: Obj[]; seq: number; sens: number }
export interface VideoProject { app: typeof APP_ID; v: 3; mode: "video"; videoName: string; W: number; H: number; teams: Teams; seq: number; sens: number; stops: StopData[] }
export type ProjectFile = (Partial<ImageProject> & { mode?: undefined; app: string }) | (Partial<VideoProject> & { mode: "video"; app: string });

export const serializeImageProject = (p: Omit<ImageProject, "app" | "v">): string => JSON.stringify({ app: APP_ID, v: 2, ...p });
export const serializeVideoProject = (p: Omit<VideoProject, "app" | "v" | "mode">): string => JSON.stringify({ app: APP_ID, v: 3, mode: "video", ...p });

/** Proje dosyasını çözer; Taktik Alan Çizici dosyası değilse hata fırlatır. */
export function parseProject(text: string): ProjectFile {
  const d = JSON.parse(text);
  if (!d || d.app !== APP_ID) throw new Error("not-project");
  return d as ProjectFile;
}
