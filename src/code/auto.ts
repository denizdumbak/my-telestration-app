// Otomatik kodlama (olay verisinden): WhoScored/Opta tarzı olay tablosundan topa sahip olma dizileri, topun bölgesi ve klip önerileri üretir.
// Saf fonksiyonlar; DOM'a bağlı değildir (Vitest ile test edilir). Girdi soccerdata WhoScored `read_events()` CSV'si ya da aynı sütunlu herhangi bir tablo.
import { parseCsv } from "./io";
import type { CodeButton, CodeEvent, CodeState } from "./model";

export interface MatchEvent {
  period: number;           // 1 = ilk devre, 2 = ikinci devre (3-4 uzatma)
  sec: number;              // maç saati (sn): dakika*60 + saniye
  type: string; ok: boolean; team: string; player: string;
  game: string;             // CSV'de birden çok maç varsa maç etiketi (yoksa "")
  x: number | null; y: number | null;   // 0-100, olayı yapan takımın hücum yönüne göre (0 = kendi kalesi)
}

const PERIODS: Record<string, number> = { firsthalf: 1, secondhalf: 2, extratimefirsthalf: 3, extratimesecondhalf: 4, penaltyshootout: 5, "1": 1, "2": 2, "3": 3, "4": 4, "5": 5 };
/** Maç saatinde devrenin başladığı an (sn). */
export const PERIOD_START: Record<number, number> = { 1: 0, 2: 2700, 3: 5400, 4: 6300 };

/** Topa temas sayılan olay türleri (topun kimde olduğunu gösterir). */
const TOUCH = new Set(["pass", "takeon", "balltouch", "ballrecovery", "interception", "clearance", "missedshots", "savedshot", "goal", "shotonpost", "keeperpickup", "claim", "punch", "keepersweeper", "cornerawarded", "offsidepass"]);
const SHOT = new Set(["missedshots", "savedshot", "goal", "shotonpost"]);
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** soccerdata `read_events()` CSV'si (ya da sütun adları aynı bir tablo) okunur. Gerekli sütunlar: period, minute, second, type, team, x, y. */
export interface MatchInfo { title: string; date: string; home: string; away: string; score: string }
export interface MatchData { events: MatchEvent[]; teams: string[]; games: string[]; info: MatchInfo | null }
const topTeams = (events: MatchEvent[]) => { const cnt = new Map<string, number>(); events.forEach((e) => e.team && cnt.set(e.team, (cnt.get(e.team) || 0) + 1)); return [...cnt.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]).slice(0, 2); };
/** Seçili maçın olayları ve takımları (CSV'de birden çok maç olabilir). */
export function forGame(d: MatchData, game: string): { events: MatchEvent[]; teams: string[] } {
  const events = d.games.length > 1 ? d.events.filter((e) => e.game === game) : d.events; return { events, teams: topTeams(events) };
}
export function parseMatchCsv(text: string): MatchData {
  const rows = parseCsv(text); if (rows.length < 2) throw new Error("empty");
  const head = rows[0].map(norm); const ix = (...n: string[]) => { for (const k of n) { const i = head.indexOf(k); if (i >= 0) return i; } return -1; };
  const cP = ix("period"), cM = ix("minute"), cS = ix("second"), cT = ix("type"), cTeam = ix("team"), cX = ix("x"), cY = ix("y"), cO = ix("outcometype", "outcome"), cPl = ix("player"), cG = ix("game");
  if (cP < 0 || cM < 0 || cT < 0 || cTeam < 0 || cX < 0) throw new Error("not-match-events");
  const events: MatchEvent[] = [];
  for (const r of rows.slice(1)) {
    const period = PERIODS[norm(r[cP] || "")]; if (!period || period > 4) continue;
    const min = parseFloat(r[cM]); if (!isFinite(min)) continue; const s = cS >= 0 ? parseFloat(r[cS]) : 0;
    const x = parseFloat(r[cX]), y = cY >= 0 ? parseFloat(r[cY]) : NaN;
    events.push({ period, sec: min * 60 + (isFinite(s) ? s : 0), type: String(r[cT] || "").trim(), ok: cO < 0 ? true : /success/i.test(r[cO] || ""), team: String(r[cTeam] || "").trim(), player: cPl >= 0 ? String(r[cPl] || "").trim() : "", game: cG >= 0 ? String(r[cG] || "").trim() : "", x: isFinite(x) ? x : null, y: isFinite(y) ? y : null });
  }
  events.sort((a, b) => a.period - b.period || a.sec - b.sec);
  const games = [...new Set(events.map((e) => e.game).filter(Boolean))];
  return { events, teams: topTeams(events), games, info: null };
}

/** `matchCentreData: {…}` nesnesini metinden, JSON olarak (betik çalıştırmadan) çıkarır: dizge ve kaçışlara duyarlı süslü parantez eşleme. */
export function extractJsonObject(text: string, key: string): unknown | null {
  const re = new RegExp('["\']?' + key + '["\']?\\s*:\\s*\\{', "g"); const m = re.exec(text); if (!m) return null;
  const start = m.index + m[0].length - 1; let depth = 0, inStr = false, q = "";
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (c === "\\") i++; else if (c === q) inStr = false; }
    else if (c === '"' || c === "'") { inStr = true; q = c; }
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) { try { return JSON.parse(text.slice(start, i + 1)); } catch (_) { return null; } }
  }
  return null;
}
const dn = (v: unknown): string => (v && typeof v === "object" ? String((v as { displayName?: unknown }).displayName ?? "") : v == null ? "" : String(v));
const vn = (v: unknown): number => (v && typeof v === "object" ? Number((v as { value?: unknown }).value) : Number(v));

/** Kaydedilmiş WhoScored maç sayfası (.html): sayfadaki matchCentreData verisinden olaylar, takımlar ve maç bilgisi. */
export function parseMatchHtml(text: string): MatchData {
  const d = extractJsonObject(text, "matchCentreData") as Record<string, unknown> | null;
  if (!d || !Array.isArray(d.events)) throw new Error("no-match-data");
  const home = d.home as { teamId?: number; name?: string } | undefined, away = d.away as { teamId?: number; name?: string } | undefined;
  if (!home || !away) throw new Error("no-match-data");
  const names = new Map<number, string>([[Number(home.teamId), String(home.name || "Ev sahibi")], [Number(away.teamId), String(away.name || "Deplasman")]]);
  const pl = (d.playerIdNameDictionary || {}) as Record<string, string>;
  const events: MatchEvent[] = [];
  for (const e of d.events as Record<string, unknown>[]) {
    const period = vn(e.period) || PERIODS[norm(dn(e.period))]; if (!period || period > 4) continue;
    const minute = Number(e.minute); if (!isFinite(minute)) continue; const second = Number(e.second);
    const x = Number(e.x), y = Number(e.y);
    events.push({ period, sec: minute * 60 + (isFinite(second) ? second : 0), type: dn(e.type), ok: /success/i.test(dn(e.outcomeType)), team: names.get(Number(e.teamId)) || "", player: pl[String(e.playerId)] || "", game: "", x: e.x == null || !isFinite(x) ? null : x, y: e.y == null || !isFinite(y) ? null : y });
  }
  if (!events.length) throw new Error("no-match-data");
  events.sort((a, b) => a.period - b.period || a.sec - b.sec);
  const date = String(d.startDate || d.startTime || "").slice(0, 10), score = String(d.ftScore || d.score || "");
  const h = names.get(Number(home.teamId))!, a = names.get(Number(away.teamId))!;
  return { events, teams: [h, a], games: [], info: { title: `${h} - ${a}`, date, home: h, away: a, score } };
}

export interface AutoOptions {
  team: string;
  /** Her devrenin başlama anı, video saniyesi cinsinden (kullanıcı videoda işaretler). */
  offset: { 1?: number; 2?: number; 3?: number; 4?: number };   // tanımsız = işaretlenmedi, o devrenin klibi üretilmez
  /** Bölge sınırları (0-100, kendi kalesinden hücuma): [b1, b2]. 1. bölge = x < b1. */
  zoneCuts: [number, number];
  /** true: 1. bölge hücum tarafı (varsayılan false: 1. bölge kendi kale tarafı). */
  zoneReverse: boolean;
  /** Dizi bu süreden (sn) kısaysa ve en çok minEvents olay içeriyorsa komşuya katılır. */
  minSpell: number; minEvents: number;
  lead: number; lag: number;
  /** true: dizi içinde top bölge değiştirdiğinde ayrı klip üret (her klip tek bölge). */
  splitZones: boolean;
  /** Bölge parçası bu süreden (sn) kısaysa önceki parçaya katılır. */
  minSegment: number;
  /** Topsuz dizi top kazanılınca bu kadar sn daha uzar (geçiş). */
  transition: number;
  /** Aynı türdeki iki klip arasındaki boşluk bundan kısaysa birleşir. */
  mergeGap: number;
  include: { with: boolean; without: boolean };
  videoDuration: number;
}
export const defaultAutoOptions = (team = ""): AutoOptions => ({ team, offset: {}, zoneCuts: [100 / 3, 200 / 3], zoneReverse: false, minSpell: 3, minEvents: 2, lead: 3, lag: 5, splitZones: true, minSegment: 4, transition: 10, mergeGap: 4, include: { with: true, without: true }, videoDuration: 0 });

export interface Spell { period: number; team: string; start: number; end: number; xs: number[]; pts: { sec: number; x: number | null }[]; n: number; key: boolean }   // start/end: maç saati (sn); key: şut/gol içerir

/** Topa temas eden ardışık olaylardan topa sahip olma dizileri: takım değişince yeni dizi. */
export function possessionSpells(evs: MatchEvent[], perspective: string, o: Pick<AutoOptions, "minSpell" | "minEvents">): Spell[] {
  const spells: Spell[] = [];
  const join = (a: Spell, b: Spell) => { a.end = Math.max(a.end, b.end); a.n += b.n; a.xs.push(...b.xs); a.pts.push(...b.pts); a.key = a.key || b.key; };
  for (const e of evs) {
    const k = norm(e.type); if (!e.team) continue;
    // başarılı müdahale topu kazandırır; başarısız müdahale, faul ve hava mücadelesi sahipliği değiştirmez
    const touch = TOUCH.has(k) || (k === "tackle" && e.ok); if (!touch) continue;
    const xt = e.x == null ? null : e.team === perspective ? e.x : 100 - e.x;      // seçilen takımın hücum yönüne göre konum
    const one: Spell = { period: e.period, team: e.team, start: e.sec, end: e.sec, xs: xt == null ? [] : [xt], pts: [{ sec: e.sec, x: xt }], n: 1, key: SHOT.has(k) };
    const last = spells[spells.length - 1];
    if (last && last.team === e.team && last.period === e.period) join(last, one); else spells.push(one);
  }
  // kısa gürültü dizilerini kaldır (şut/gol içeren dizi asla): komşular aynı takımsa birleşir
  const out: Spell[] = [];
  const short = (s: Spell) => !s.key && s.end - s.start < o.minSpell && s.n <= o.minEvents;
  for (let i = 0; i < spells.length; i++) {
    const s = spells[i], prev = out[out.length - 1], next = spells[i + 1];
    if (short(s) && prev && prev.period === s.period && next && next.period === s.period && next.team === prev.team) { join(prev, s); continue; }
    if (prev && prev.team === s.team && prev.period === s.period) { join(prev, s); continue; }
    out.push({ ...s, xs: [...s.xs], pts: [...s.pts] });
  }
  const merged: Spell[] = [];
  for (const s of out) { const p = merged[merged.length - 1]; if (p && p.team === s.team && p.period === s.period) join(p, s); else merged.push(s); }
  return merged;
}

/** Bölge numarası (1-3): dizideki konumların çoğunluğu. Konum yoksa null. */
export function zoneOf(xs: number[], o: Pick<AutoOptions, "zoneCuts" | "zoneReverse">): number | null {
  if (!xs.length) return null; const c = [0, 0, 0];
  for (const x of xs) c[x < o.zoneCuts[0] ? 0 : x < o.zoneCuts[1] ? 1 : 2]++;
  let z = c.indexOf(Math.max(...c)); if (o.zoneReverse) z = 2 - z; return z + 1;
}

/** Dizi içinde topun bölgesine göre parçalar: [başlangıç, bitiş (maç sn), bölge]. Kısa parçalar öncekine katılır. */
export function zoneSegments(sp: Spell, o: Pick<AutoOptions, "zoneCuts" | "zoneReverse" | "splitZones" | "minSegment">): { a: number; b: number; zone: number | null }[] {
  if (!o.splitZones) return [{ a: sp.start, b: sp.end, zone: zoneOf(sp.xs, o) }];
  const z = (x: number) => zoneOf([x], o)!;
  const segs: { a: number; b: number; zone: number | null }[] = [];
  for (const p of sp.pts) {
    if (p.x == null) continue; const zz = z(p.x); const l = segs[segs.length - 1];
    if (l && l.zone === zz) l.b = p.sec; else segs.push({ a: p.sec, b: p.sec, zone: zz });
  }
  if (!segs.length) return [{ a: sp.start, b: sp.end, zone: null }];
  // parça sınırları: her parça bir sonrakinin ilk noktasına kadar sürer, ilk parça dizi başından, son parça dizi sonuna kadar
  segs.forEach((g, i) => { g.b = i + 1 < segs.length ? segs[i + 1].a : sp.end; }); segs[0].a = sp.start;
  const out: typeof segs = [];
  for (const g of segs) {
    const l = out[out.length - 1];
    if (l && (l.zone === g.zone || g.b - g.a < o.minSegment)) l.b = g.b; else out.push({ ...g });
  }
  // baştaki kısa parça sonrakine katılır
  while (out.length > 1 && out[0].b - out[0].a < o.minSegment) { out[1].a = out[0].a; out.shift(); }
  return out;
}

export interface AutoClip { kind: "with" | "without"; zone: number | null; t0: number; t1: number; n: number; period: number; gt: number }

/** Maç saatini (devre, saniye) video saniyesine çevirir. */
export const toVideo = (period: number, sec: number, off: AutoOptions["offset"]) => ((off as Record<number, number | undefined>)[period] ?? 0) + sec - (PERIOD_START[period] ?? 0);
const marked = (off: AutoOptions["offset"], p: number) => typeof (off as Record<number, number | undefined>)[p] === "number";

/** Verideki devreler ve durumları: işaretlenmemiş devreler için klip üretilmez; 2. devre 1. devrenin bitişinden önce işaretlendiyse uyarı. */
export function periodReport(evs: MatchEvent[], o: Pick<AutoOptions, "offset">): { periods: number[]; missing: number[]; warn: string[] } {
  const periods = [...new Set(evs.map((e) => e.period))].sort();
  const missing = periods.filter((p) => !marked(o.offset, p));
  const warn: string[] = [];
  const o1 = o.offset[1], o2 = o.offset[2];
  if (typeof o1 === "number" && typeof o2 === "number") {
    const p1 = evs.filter((e) => e.period === 1); const len = p1.length ? Math.max(...p1.map((e) => e.sec)) - PERIOD_START[1] : 2700;
    if (o2 < o1 + len) warn.push(`2. devre başlangıcı (${o2.toFixed(0)} sn), 1. devrenin bitişinden (${(o1 + len).toFixed(0)} sn) önce görünüyor: iki devrenin klipleri üst üste biner. Videoda 2. devrenin başladığı anı işaretle.`);
  }
  return { periods, missing, warn };
}

/** Klip önerileri: seçilen takımın toplu ve topsuz dizileri, bölgeyle birlikte. */
export function suggestClips(evs: MatchEvent[], o: AutoOptions): AutoClip[] {
  const dur = o.videoDuration > 0 ? o.videoDuration : Infinity;
  const spells = possessionSpells(evs, o.team, o);
  const raw: AutoClip[] = [];
  spells.forEach((s) => {
    if (!marked(o.offset, s.period)) return;
    const kind = s.team === o.team ? "with" : "without"; if (!o.include[kind]) return;
    const ext = kind === "without" ? Math.max(o.lag, o.transition) : o.lag;
    const segs = zoneSegments(s, o);
    segs.forEach((g, i) => {
      const a = toVideo(s.period, g.a, o.offset) - o.lead, b = toVideo(s.period, g.b, o.offset) + (i === segs.length - 1 ? ext : 0);
      raw.push({ kind, zone: g.zone, t0: Math.max(0, a), t1: Math.min(dur, b), n: s.n, period: s.period, gt: g.a });
    });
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
  events.forEach((e) => { e.auto = autoSig(e); });
  return { events, buttons, tagGroups };
}

export const autoSig = (e: Pick<CodeEvent, "cat" | "t0" | "t1" | "tags" | "note">) => `${e.cat}|${e.t0}|${e.t1}|${e.tags.join(",")}|${e.note}`;
/** Otomatik olay hâlâ ilk haliyle mi (elle düzeltilmedi)? */
export const autoUntouched = (e: CodeEvent) => e.auto != null && e.auto === autoSig(e);

/** Otomatik olayları temizler: elle düzeltilenler (süre, kod, etiket, not, oyuncu) ve elle kodlananlar kalır. Silinen sayısını döndürür. */
export function clearAuto(st: CodeState): number {
  const before = st.events.length; st.events = st.events.filter((e) => !(autoUntouched(e) && e.players.length === 0)); return before - st.events.length;
}
/** Otomatik olayları yeniler: eski dokunulmamış otomatik olaylar silinir; elle düzeltilmiş otomatik olayla aynı koda ait ve süresi çakışan yeni olay eklenmez (ikinci kopya olmaz). */
export function applyAuto(st: CodeState, events: CodeEvent[], buttons: CodeButton[], tagGroups: CodeState["tagGroups"]): { added: number; removed: number; skipped: number } {
  const removed = clearAuto(st);
  const kept = st.events.filter((e) => e.auto != null);
  const fresh = events.filter((n) => !kept.some((k) => k.cat === n.cat && Math.min(k.t1, n.t1) - Math.max(k.t0, n.t0) > 0.5 * Math.min(k.t1 - k.t0, n.t1 - n.t0)));
  st.buttons = buttons; st.tagGroups = tagGroups;
  fresh.forEach((e) => { e.id = st.seq++; st.events.push(e); });
  return { added: fresh.length, removed, skipped: events.length - fresh.length };
}
