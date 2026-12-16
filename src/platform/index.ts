import type { Platform } from "./types";
export type { Platform, ExternalItem } from "./types";

let current: Platform | null = null;
/** Başlangıçta bir kez çağrılır (main.ts). Electron sürümünde burada electron uygulaması verilecek. */
export function setPlatform(p: Platform) { current = p; }
export const platform = new Proxy({} as Platform, {
  get(_t, k) {
    if (!current) throw new Error("Platform henüz ayarlanmadı");
    return (current as unknown as Record<string | symbol, unknown>)[k];
  },
});
