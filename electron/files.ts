import fs from "node:fs";
import path from "node:path";

export const VIDEO_EXT = new Set([".mp4", ".m4v", ".mov", ".webm", ".ogv"]);
export const IMAGE_MIME: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".bmp": "image/bmp" };
export const PROJECT_EXT = new Set([".tac", ".json"]);
export const MAX_PROJECT_BYTES = 512 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 128 * 1024 * 1024;

export type Kind = "project" | "video" | "image" | null;
export function kindOf(p: string): Kind {
  const e = path.extname(p).toLowerCase();
  if (PROJECT_EXT.has(e)) return "project";
  if (VIDEO_EXT.has(e)) return "video";
  if (e in IMAGE_MIME) return "image";
  return null;
}
/** Sadece dosya adı (dizin ayırıcısı ve kontrol karakteri olmadan) ve izin verilen uzantı. */
export function safeFileName(name: string, fallback = "telestrasyon"): string {
  const base = path.basename(String(name)).replace(/[\u0000-\u001f<>:"/\\|?*]/g, "_").slice(0, 120);
  return base && base !== "." && base !== ".." ? base : fallback;
}
export function withExt(name: string, ext: string): string {
  const cur = path.extname(name);
  return (cur ? name.slice(0, -cur.length) : name) + ext;
}
export function isFile(p: string): boolean { try { return fs.statSync(p).isFile(); } catch (_) { return false; } }
/** Atomik yazma: önce geçici dosya, sonra yeniden adlandırma. */
export function writeAtomic(target: string, text: string) {
  const tmp = target + ".tmp-" + process.pid;
  fs.writeFileSync(tmp, text, "utf8");
  fs.renameSync(tmp, target);
}
