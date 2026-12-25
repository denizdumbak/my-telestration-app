// Otomatik kodlama olaylarından oynatma listesi kurar: tür (toplu/topsuz) ve bölge seçimi, tek ya da ayrı listeler, tekrarsız ardışık klipler. Saf fonksiyonlar.
import type { CodeEvent } from "../code/model";
import { AUTO_TAGS } from "../code/auto";
import { type Clip, type ClipState, type Playlist, MIN_CLIP, makeClip, newPlaylist } from "./model";

export type Kind = "toplu-oyun" | "topsuz-oyun";
export type SplitMode = "one" | "kind" | "kind-zone";
export interface ListOptions { kinds: Kind[]; /** 1-3; boş = tüm bölgeler (bölgesi bilinmeyenler dahil). */ zones: number[]; split: SplitMode }
export const AUTO_PREFIX = "Oto · ";

export const kindName = (k: string) => (k === "toplu-oyun" ? "Toplu" : "Topsuz");
export const zoneOfEvent = (e: CodeEvent): number | null => { const i = AUTO_TAGS.findIndex((t) => e.tags.includes(t)); return i < 0 ? null : i + 1; };
export const isAutoKind = (e: CodeEvent) => e.auto != null && (e.cat === "toplu-oyun" || e.cat === "topsuz-oyun");

/** Ardışık kliplerde aynı saniyeler tekrar etmesin: önceki klibin bittiği yerden sonrası alınır; tamamen içeride kalan klip düşer, kalan kısım MIN_CLIP'ten kısaysa düşer. */
export function dedupeRanges<T extends { t0: number; t1: number }>(items: T[]): { items: T[]; trimmed: number; dropped: number } {
  const out: T[] = []; let end = -Infinity, trimmed = 0, dropped = 0;
  for (const it of [...items].sort((a, b) => a.t0 - b.t0 || a.t1 - b.t1)) {
    let a = it.t0; const b = it.t1;
    if (a < end) { trimmed += Math.min(b, end) - a; a = end; }
    if (b - a < MIN_CLIP) { dropped++; continue; }
    out.push({ ...it, t0: Math.round(a * 1000) / 1000 }); end = b;
  }
  return { items: out, trimmed: Math.round(trimmed * 10) / 10, dropped };
}

const clipName = (e: CodeEvent) => { const z = zoneOfEvent(e); return `${kindName(e.cat)}${z ? " · " + z + ". bölge" : ""}`; };
export interface BuiltList { name: string; clips: Clip[] }
/** Seçime uyan otomatik olaylardan listeler (maç sırasıyla). Her liste kendi içinde tekrarsızdır. */
export function buildAutoLists(st: ClipState, events: CodeEvent[], o: ListOptions, dur: number): { lists: BuiltList[]; total: number; trimmed: number; dropped: number } {
  const sel = events.filter((e) => isAutoKind(e) && o.kinds.includes(e.cat as Kind) && (!o.zones.length || o.zones.includes(zoneOfEvent(e) ?? 0))).sort((a, b) => a.t0 - b.t0);
  const groups = new Map<string, CodeEvent[]>();
  for (const e of sel) {
    const z = zoneOfEvent(e);
    const key = o.split === "one" ? "" : o.split === "kind" ? kindName(e.cat) : `${kindName(e.cat)}${z ? " · " + z + ". bölge" : " · bölgesiz"}`;
    (groups.get(key) || groups.set(key, []).get(key)!).push(e);
  }
  let trimmed = 0, dropped = 0, total = 0;
  const lists: BuiltList[] = [...groups.entries()].map(([key, evs]) => {
    const raw = evs.map((e) => ({ t0: e.t0, t1: e.t1, e }));
    const d = dedupeRanges(raw); trimmed += d.trimmed; dropped += d.dropped;
    const clips = d.items.map((r) => makeClip(st, clipName(r.e), r.t0, r.t1, dur, { note: r.e.note, evId: r.e.id }));
    total += clips.reduce((a, c) => a + c.t1 - c.t0, 0);
    return { name: AUTO_PREFIX + (key || "Tümü"), clips };
  });
  return { lists, total, trimmed, dropped };
}
/** Eski otomatik listeleri siler, yenilerini ekler (kopya olmaz). İlk yeni listeyi etkin yapar. */
export function installAutoLists(st: ClipState, built: BuiltList[]): Playlist[] {
  st.lists = st.lists.filter((l) => !l.name.startsWith(AUTO_PREFIX));
  const made = built.map((b) => { const pl = newPlaylist(st, b.name); pl.clips = b.clips; return pl; });
  if (made.length) st.active = made[0].id; return made;
}
