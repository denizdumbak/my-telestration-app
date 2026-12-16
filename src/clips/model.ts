// Klip ve oynatma listesi modeli (Faz 3b). Saf fonksiyonlar: DOM'a ve duruma bağlı değildir (Vitest ile test edilir).
import type { CodeEvent } from "../code/model";

export interface Clip {
  id: number; name: string; note: string;
  /** Giriş ve çıkış noktaları (kaynak video saniyesi). */
  t0: number; t1: number;
  /** Klibin geldiği olay (varsa). */
  evId: number | null;
  /** Aralıktaki durak ve aralık çizimleri klibe dahil mi (varsayılan evet). */
  draw: boolean;
}
export interface Playlist {
  id: number; name: string; clips: Clip[];
  /** Klipler arası geçiş: kesme (süre yok) ya da solma (siyaha sol, siyahtan gel). */
  trans: "cut" | "fade";
  transSec: number;
  /** Her klibin önüne klip adı ve notunu gösteren başlık kartı. */
  cards: boolean;
  cardSec: number;
}
export interface ClipState { lists: Playlist[]; active: number | null; seq: number }

export const OUT_FPS = 30;
export const TRANS_MIN = 0.3, TRANS_MAX = 1, CARD_MIN = 1, CARD_MAX = 6, MIN_CLIP = 0.5;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** Süreyi çıktı kare sayısına çevirir (sentetik kareler: başlık kartı, geçiş). */
export const framesOf = (sec: number) => Math.max(0, Math.round(sec * OUT_FPS));

export const newClipState = (): ClipState => ({ lists: [], active: null, seq: 1 });
export const newPlaylist = (st: ClipState, name?: string): Playlist => {
  const pl: Playlist = { id: st.seq++, name: name || `Liste ${st.lists.length + 1}`, clips: [], trans: "fade", transSec: 0.5, cards: false, cardSec: 2 };
  st.lists.push(pl); st.active = pl.id; return pl;
};
export const activeList = (st: ClipState): Playlist | undefined => st.lists.find((l) => l.id === st.active) || st.lists[0];

/** Giriş/çıkışı video süresi içine alır ve en az MIN_CLIP uzunluk bırakır. */
export function normRange(t0: number, t1: number, dur: number): [number, number] {
  const hi = dur > 0 ? dur : Infinity;
  let a = clamp(t0, 0, hi), b = clamp(t1, 0, hi);
  if (b < a) [a, b] = [b, a];
  if (b - a < MIN_CLIP) { b = Math.min(hi, a + MIN_CLIP); if (b - a < MIN_CLIP) a = Math.max(0, b - MIN_CLIP); }
  return [r3(a), r3(b)];
}
export function makeClip(st: ClipState, name: string, t0: number, t1: number, dur: number, extra: Partial<Clip> = {}): Clip {
  const [a, b] = normRange(t0, t1, dur);
  return { id: st.seq++, name, note: "", t0: a, t1: b, evId: null, draw: true, ...extra };
}
export const clipFromEvent = (st: ClipState, e: CodeEvent, name: string, dur: number): Clip => makeClip(st, name, e.t0, e.t1, dur, { note: e.note || "", evId: e.id });

/** Dizide öğe taşır (sürükle-bırak sıralama). */
export function moveItem<T>(arr: T[], from: number, to: number): boolean {
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return false;
  const [x] = arr.splice(from, 1); arr.splice(to, 0, x); return true;
}

/** Klibe bağlı çizimler: aralığa düşen duraklar ve aralıkla kesişen aralık çizimleri. */
export const stopsIn = <T extends { t: number }>(stops: T[], c: Clip): T[] => (c.draw ? stops.filter((s) => s.t >= c.t0 - 1e-3 && s.t < c.t1 - 1e-3).sort((a, b) => a.t - b.t) : []);
export const rangeIn = <T extends { t0?: number; t1?: number }>(objs: T[], c: Clip): T[] => (c.draw ? objs.filter((o) => typeof o.t0 === "number" && typeof o.t1 === "number" && o.t0 < c.t1 && o.t1 > c.t0) : []);

export type Seg =
  | { kind: "card"; clip: number; start: number; dur: number }
  | { kind: "clip"; clip: number; start: number; dur: number; hold: number }
  | { kind: "fade"; clip: number; start: number; dur: number };
/** Çıktı zaman planı: [geçiş] [başlık kartı] klip, klip… Her segmentin başlangıcı ve süresi (sn). Klip süresi = aralık + içindeki durakların donma süreleri.
 *  Toplam = klip süreleri + başlık kartları + geçişler. Kart ve geçiş süreleri çıktı karesine yuvarlanır. */
export function planPlaylist(pl: Playlist, holdOf: (c: Clip) => number): { segs: Seg[]; total: number } {
  const segs: Seg[] = []; let at = 0;
  const cardDur = framesOf(pl.cardSec) / OUT_FPS, fadeDur = framesOf(pl.transSec) / OUT_FPS;
  pl.clips.forEach((c, i) => {
    if (i > 0 && pl.trans === "fade" && fadeDur > 0) { segs.push({ kind: "fade", clip: i, start: at, dur: fadeDur }); at += fadeDur; }
    if (pl.cards && cardDur > 0) { segs.push({ kind: "card", clip: i, start: at, dur: cardDur }); at += cardDur; }
    const hold = holdOf(c), dur = c.t1 - c.t0 + hold;
    segs.push({ kind: "clip", clip: i, start: at, dur, hold }); at += dur;
  });
  return { segs, total: at };
}
export const setTransSec = (pl: Playlist, v: number) => { pl.transSec = r3(clamp(v, TRANS_MIN, TRANS_MAX)); };
export const setCardSec = (pl: Playlist, v: number) => { pl.cardSec = r3(clamp(v, CARD_MIN, CARD_MAX)); };

/** Proje dosyasından gelen veriyi güvenli biçime getirir (v6 ve öncesinde alan yoktur). */
export function sanitizeClips(raw: unknown): ClipState {
  const st = newClipState(); const d = raw as Partial<ClipState> | null | undefined;
  if (!d || !Array.isArray(d.lists)) return st;
  let max = 0;
  for (const l of d.lists as Partial<Playlist>[]) {
    const pl: Playlist = { id: +(l.id as number) || ++max, name: String(l.name || "Liste"), clips: [], trans: l.trans === "cut" ? "cut" : "fade", transSec: 0.5, cards: !!l.cards, cardSec: 2 };
    setTransSec(pl, +(l.transSec as number) || 0.5); setCardSec(pl, +(l.cardSec as number) || 2);
    for (const c of (Array.isArray(l.clips) ? l.clips : []) as Partial<Clip>[]) {
      const t0 = +(c.t0 as number), t1 = +(c.t1 as number); if (!isFinite(t0) || !isFinite(t1)) continue;
      pl.clips.push({ id: +(c.id as number) || ++max, name: String(c.name || "Klip"), note: String(c.note || ""), t0: Math.min(t0, t1), t1: Math.max(t0, t1), evId: typeof c.evId === "number" ? c.evId : null, draw: c.draw !== false });
    }
    max = Math.max(max, pl.id, ...pl.clips.map((c) => c.id)); st.lists.push(pl);
  }
  st.seq = Math.max(+(d.seq as number) || 1, max + 1);
  st.active = st.lists.some((l) => l.id === d.active) ? (d.active as number) : st.lists[0]?.id ?? null;
  return st;
}
