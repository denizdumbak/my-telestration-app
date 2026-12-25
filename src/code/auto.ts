// Otomatik kodlama (olay verisinden): WhoScored/Opta tarzı olay tablosundan topa sahip olma dizileri, topun bölgesi ve klip önerileri üretir.
// Saf fonksiyonlar; DOM'a bağlı değildir (Vitest ile test edilir). Girdi soccerdata WhoScored `read_events()` CSV'si ya da aynı sütunlu herhangi bir tablo.
import { parseCsv } from "./io";
import type { CodeButton, CodeEvent, CodeState } from "./model";

export interface MatchEvent {
  period: number;           // 1 = ilk devre, 2 = ikinci devre (3-4 uzatma)
  sec: number;              // maç saati (sn): dakika*60 + saniye
  type: string; ok: boolean; team: string; player: string;
  x: number | null; y: number | null;   // 0-100, olayı yapan takımın hücum yönüne göre (0 = kendi kalesi)
}

const PERIODS: Record<string, number> = { firsthalf: 1, secondhalf: 2, extratimefirsthalf: 3, extratimesecondhalf: 4, penaltyshootout: 5, "1": 1, "2": 2, "3": 3, "4": 4, "5": 5 };
/** Maç saatinde devrenin başladığı an (sn). */
export const PERIOD_START: Record<number, number> = { 1: 0, 2: 2700, 3: 5400, 4: 6300 };

/** Topa temas sayılan olay türleri (topun kimde olduğunu gösterir). */
const TOUCH = new Set(["pass", "takeon", "balltouch", "ballrecovery", "interception", "clearance", "missedshots", "savedshot", "goal", "shotonpost", "keeperpickup", "claim", "punch", "keepersweeper", "cornerawarded", "offsidepass"]);
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** soccerdata `read_events()` CSV'si (ya da sütun adları aynı bir tablo) okunur. Gerekli sütunlar: period, minute, second, type, team, x, y. */
export function parseMatchCsv(text: string): { events: MatchEvent[]; teams: string[] } {
  const rows = parseCsv(text); if (rows.length < 2) throw new Error("empty");
  const head = rows[0].map(norm); const ix = (...n: string[]) => { for (const k of n) { const i = head.indexOf(k); if (i >= 0) return i; } return -1; };
  const cP = ix("period"), cM = ix("minute"), cS = ix("second"), cT = ix("type"), cTeam = ix("team"), cX = ix("x"), cY = ix("y"), cO = ix("outcometype", "outcome"), cPl = ix("player");
  if (cP < 0 || cM < 0 || cT < 0 || cTeam < 0 || cX < 0) throw new Error("not-match-events");
  const events: MatchEvent[] = [];
  for (const r of rows.slice(1)) {
    const period = PERIODS[norm(r[cP] || "")]; if (!period || period > 4) continue;
    const min = parseFloat(r[cM]); if (!isFinite(min)) continue; const s = cS >= 0 ? parseFloat(r[cS]) : 0;
    const x = parseFloat(r[cX]), y = cY >= 0 ? parseFloat(r[cY]) : NaN;
    events.push({ period, sec: min * 60 + (isFinite(s) ? s : 0), type: String(r[cT] || "").trim(), ok: cO < 0 ? true : /success/i.test(r[cO] || ""), team: String(r[cTeam] || "").trim(), player: cPl >= 0 ? String(r[cPl] || "").trim() : "", x: isFinite(x) ? x : null, y: isFinite(y) ? y : null });
  }
  events.sort((a, b) => a.period - b.period || a.sec - b.sec);
  const cnt = new Map<string, number>(); events.forEach((e) => e.team && cnt.set(e.team, (cnt.get(e.team) || 0) + 1));
  return { events, teams: [...cnt.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]).slice(0, 2) };
}

export interface AutoOptions {
  team: string;
  /** Her devrenin başlama anı, video saniyesi cinsinden (kullanıcı videoda işaretler). */
  offset: { 1: number; 2: number; 3?: number; 4?: number };
  /** Bölge sınırları (0-100, kendi kalesinden hücuma): [b1, b2]. 1. bölge = x < b1. */
  zoneCuts: [number, number];
  /** true: 1. bölge hücum tarafı (varsayılan false: 1. bölge kendi kale tarafı). */
  zoneReverse: boolean;
  /** Dizi bu süreden (sn) kısaysa ve en çok minEvents olay içeriyorsa komşuya katılır. */
  minSpell: number; minEvents: number;
  lead: number; lag: number;
  /** Topsuz dizi top kazanılınca bu kadar sn daha uzar (geçiş). */
  transition: number;
  /** Aynı türdeki iki klip arasındaki boşluk bundan kısaysa birleşir. */
  mergeGap: number;
  include: { with: boolean; without: boolean };
  videoDuration: number;
}
export const defaultAutoOptions = (team = ""): AutoOptions => ({ team, offset: { 1: 0, 2: 0 }, zoneCuts: [100 / 3, 200 / 3], zoneReverse: false, minSpell: 3, minEvents: 2, lead: 3, lag: 5, transition: 10, mergeGap: 4, include: { with: true, without: true }, videoDuration: 0 });

export interface Spell { period: number; team: string; start: number; end: number; xs: number[]; n: number }   // start/end: maç saati (sn)

/** Topa temas eden ardışık olaylardan topa sahip olma dizileri: takım değişince yeni dizi. */
export function possessionSpells(evs: MatchEvent[], perspective: string, o: Pick<AutoOptions, "minSpell" | "minEvents">): Spell[] {
  const spells: Spell[] = [];
  for (const e of evs) {
    const k = norm(e.type); if (!e.team) continue;
    // başarılı müdahale topu kazandırır; başarısız müdahale, faul ve hava mücadelesi sahipliği değiştirmez
    const touch = TOUCH.has(k) || (k === "tackle" && e.ok); if (!touch) continue;
    const xt = e.x == null ? null : e.team === perspective ? e.x : 100 - e.x;      // seçilen takımın hücum yönüne göre konum
    const last = spells[spells.length - 1];
    if (last && last.team === e.team && last.period === e.period) { last.end = e.sec; last.n++; if (xt != null) last.xs.push(xt); }
    else spells.push({ period: e.period, team: e.team, start: e.sec, end: e.sec, xs: xt == null ? [] : [xt], n: 1 });
  }
  // kısa gürültü dizilerini kaldır: komşular aynı takımsa birleşir, değilse öncekine katılır
  const out: Spell[] = [];
  const short = (s: Spell) => s.end - s.start < o.minSpell && s.n <= o.minEvents;
  for (let i = 0; i < spells.length; i++) {
    const s = spells[i], prev = out[out.length - 1], next = spells[i + 1];
    if (short(s) && prev && prev.period === s.period && next && next.period === s.period && next.team === prev.team) { prev.end = Math.max(prev.end, s.end); prev.n += s.n; prev.xs.push(...s.xs); continue; }
    if (prev && prev.team === s.team && prev.period === s.period) { prev.end = s.end; prev.n += s.n; prev.xs.push(...s.xs); continue; }
    out.push({ ...s, xs: [...s.xs] });
  }
  // gürültü kaldırma sonrası yan yana kalan aynı takım dizilerini birleştir
  const merged: Spell[] = [];
  for (const s of out) { const p = merged[merged.length - 1]; if (p && p.team === s.team && p.period === s.period) { p.end = s.end; p.n += s.n; p.xs.push(...s.xs); } else merged.push(s); }
  return merged;
}

/** Bölge numarası (1-3): dizideki konumların çoğunluğu. Konum yoksa null. */
export function zoneOf(xs: number[], o: Pick<AutoOptions, "zoneCuts" | "zoneReverse">): number | null {
  if (!xs.length) return null; const c = [0, 0, 0];
  for (const x of xs) c[x < o.zoneCuts[0] ? 0 : x < o.zoneCuts[1] ? 1 : 2]++;
  let z = c.indexOf(Math.max(...c)); if (o.zoneReverse) z = 2 - z; return z + 1;
}

export interface AutoClip { kind: "with" | "without"; zone: number | null; t0: number; t1: number; n: number; period: number; gt: number }

/** Maç saatini (devre, saniye) video saniyesine çevirir. */
export const toVideo = (period: number, sec: number, off: AutoOptions["offset"]) => ((off as Record<number, number | undefined>)[period] ?? 0) + sec - (PERIOD_START[period] ?? 0);

/** Klip önerileri: seçilen takımın toplu ve topsuz dizileri, bölgeyle birlikte. */
export function suggestClips(evs: MatchEvent[], o: AutoOptions): AutoClip[] {
  const dur = o.videoDuration > 0 ? o.videoDuration : Infinity;
  const spells = possessionSpells(evs, o.team, o);
  const raw: AutoClip[] = [];
  spells.forEach((s) => {
    const kind = s.team === o.team ? "with" : "without"; if (!o.include[kind]) return;
    const ext = kind === "without" ? Math.max(o.lag, o.transition) : o.lag;
    const a = toVideo(s.period, s.start, o.offset) - o.lead, b = toVideo(s.period, s.end, o.offset) + ext;
    raw.push({ kind, zone: zoneOf(s.xs, o), t0: Math.max(0, a), t1: Math.min(dur, b), n: s.n, period: s.period, gt: s.start });
  });
  // aynı tür ve bölgedeki yakın klipleri birleştir
  const out: AutoClip[] = [];
  for (const c of raw.filter((c) => c.t1 > c.t0).sort((a, b) => a.t0 - b.t0)) {
    const p = [...out].reverse().find((x) => x.kind === c.kind && x.zone === c.zone);
    if (p && c.t0 - p.t1 < o.mergeGap) { p.t1 = Math.max(p.t1, c.t1); p.n += c.n; } else out.push({ ...c });
  }
  return out;
}

export const AUTO_COLORS = { with: "#2ec4b6", without: "#ff9f1c" };
export const AUTO_TAGS = ["1. bölge", "2. bölge", "3. bölge"];

/** Klip önerilerini Kodla olaylarına çevirir; "Toplu oyun" ve "Topsuz oyun" kodları ile "Bölge" etiket grubu yoksa eklenir. */
export function clipsToEvents(clips: AutoClip[], st: CodeState): { events: CodeEvent[]; buttons: CodeButton[]; tagGroups: CodeState["tagGroups"] } {
  const buttons = [...st.buttons];
  const need = (id: string, name: string, color: string) => { if (!buttons.some((b) => b.id === id)) buttons.push({ id, name, color, key: "", lead: 3, lag: 5, mode: "moment" }); };
  need("toplu-oyun", "Toplu oyun", AUTO_COLORS.with); need("topsuz-oyun", "Topsuz oyun", AUTO_COLORS.without);
  const tagGroups = st.tagGroups.map((g) => ({ ...g, tags: [...g.tags] }));
  let zg = tagGroups.find((g) => g.id === "otobolge");
  if (!zg) { zg = { id: "otobolge", name: "Oyun bölgesi", tags: [] }; tagGroups.push(zg); }
  AUTO_TAGS.forEach((t) => { if (!zg!.tags.includes(t)) zg!.tags.push(t); });
  let seq = st.seq;
  const events: CodeEvent[] = clips.map((c) => ({
    id: seq++, cat: c.kind === "with" ? "toplu-oyun" : "topsuz-oyun", t: Math.round(c.t0 * 1000) / 1000, t0: Math.round(c.t0 * 1000) / 1000, t1: Math.round(c.t1 * 1000) / 1000,
    tags: c.zone ? [AUTO_TAGS[c.zone - 1]] : [], players: [], note: `Otomatik · ${c.period}. devre ${Math.floor(c.gt / 60)}'`,
  }));
  return { events, buttons, tagGroups };
}
