// Olayların CSV ve XML (Sportscode / LongoMatch "instance" biçimi) olarak dışa ve içe aktarılması. Saf fonksiyonlar.
import { type CodeButton, type CodeEvent, type CodeState, type Player, slug } from "./model";

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const fmt = (x: number) => String(r3(x));

// ---------- CSV ----------
export const CSV_HEAD = ["id", "kategori", "baslangic_sn", "bitis_sn", "an_sn", "etiketler", "oyuncular", "oyuncu_adlari", "not"];
const q = (s: string) => (/[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
const pkey = (p: Player) => `${p.team}:${p.no}`;

/** Olaylar CSV: noktalı virgül ayırıcı değil, virgül; çok değerli alanlar "|" ile ayrılır. UTF-8 BOM'u çağıran ekler. */
export function eventsToCsv(st: CodeState): string {
  const name = (id: string) => st.buttons.find((b) => b.id === id)?.name || id;
  const pl = (id: string) => st.roster.find((p) => p.id === id);
  const rows = [...st.events].sort((a, b) => a.t0 - b.t0).map((e) => [
    String(e.id), name(e.cat), fmt(e.t0), fmt(e.t1), fmt(e.t), e.tags.join("|"),
    e.players.map((id) => { const p = pl(id); return p ? pkey(p) : id; }).join("|"),
    e.players.map((id) => pl(id)?.name || "").join("|"), e.note,
  ].map(q).join(","));
  return [CSV_HEAD.join(","), ...rows].join("\r\n") + "\r\n";
}
export function parseCsv(text: string): string[][] {
  const out: string[][] = []; let row: string[] = [], cur = "", inq = false;
  text = text.replace(/^﻿/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inq) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else inq = false; } else cur += c; }
    else if (c === '"') inq = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cur); cur = ""; if (row.some((x) => x !== "")) out.push(row); row = []; }
    else cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); if (row.some((x) => x !== "")) out.push(row); }
  return out;
}

export interface Imported { events: CodeEvent[]; buttons: CodeButton[]; roster: Player[] }
const PALETTE = ["#ff9f1c", "#e63946", "#2ec4b6", "#ffd60a", "#9d4edd", "#4cc9f0", "#06d6a0", "#ef476f", "#b5838d", "#8ecae6"];

/** Eksik kategorileri ve oyuncuları mevcut duruma göre kurar; olay kimlikleri st.seq'ten yeniden verilir. */
class Merger {
  buttons: CodeButton[]; roster: Player[]; added: CodeButton[] = []; addedPlayers: Player[] = [];
  constructor(private st: CodeState) { this.buttons = [...st.buttons]; this.roster = [...st.roster]; }
  cat(name: string, color?: string): string {
    const f = this.buttons.find((b) => b.name === name || b.id === name); if (f) return f.id;
    const id = slug(name, new Set(this.buttons.map((b) => b.id)));
    const nb: CodeButton = { id, name, color: color || PALETTE[this.buttons.length % PALETTE.length], key: "", lead: 5, lag: 5, mode: "moment" };
    this.buttons.push(nb); this.added.push(nb); return id;
  }
  player(team: "A" | "B", no: number, name = ""): string {
    const f = this.roster.find((p) => p.team === team && p.no === no); if (f) { if (name && !f.name) f.name = name; return f.id; }
    const p: Player = { id: `${team}${no}`, team, no, name, pos: "" }; this.roster.push(p); this.addedPlayers.push(p); return p.id;
  }
}
const parsePk = (s: string): { team: "A" | "B"; no: number } | null => { const m = /^([AB]):(\d+)$/.exec(s.trim()); return m ? { team: m[1] as "A" | "B", no: +m[2] } : null; };

export function importCsv(text: string, st: CodeState): Imported {
  const rows = parseCsv(text); if (rows.length < 2) throw new Error("empty");
  const head = rows[0].map((h) => h.trim().toLowerCase()); const ix = (n: string) => head.indexOf(n);
  if (ix("kategori") < 0 || ix("baslangic_sn") < 0) throw new Error("not-events-csv");
  const g = (r: string[], n: string) => (ix(n) >= 0 ? r[ix(n)] ?? "" : "");
  const m = new Merger(st); const events: CodeEvent[] = []; let seq = st.seq;
  for (const r of rows.slice(1)) {
    const t0 = parseFloat(g(r, "baslangic_sn")), t1 = parseFloat(g(r, "bitis_sn"));
    if (!isFinite(t0)) continue;
    const t = parseFloat(g(r, "an_sn")); const names = g(r, "oyuncu_adlari").split("|");
    const players = g(r, "oyuncular").split("|").filter(Boolean).map((s, i) => { const p = parsePk(s); return p ? m.player(p.team, p.no, names[i] || "") : s; });
    events.push({ id: seq++, cat: m.cat(g(r, "kategori")), t: isFinite(t) ? t : t0, t0, t1: isFinite(t1) ? Math.max(t0, t1) : t0, tags: g(r, "etiketler").split("|").filter(Boolean), players, note: g(r, "not") });
  }
  return { events, buttons: m.buttons, roster: m.roster };
}

// ---------- XML (Sportscode / LongoMatch uyumlu instance biçimi) ----------
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const unesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, "&");
const to16 = (hex: string, i: number) => Math.round((parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255) * 65535);
const from16 = (v: number) => Math.round((Math.max(0, Math.min(65535, v)) / 65535) * 255).toString(16).padStart(2, "0");

export function eventsToXml(st: CodeState, videoName = ""): string {
  const name = (id: string) => st.buttons.find((b) => b.id === id)?.name || id;
  const pl = (id: string) => st.roster.find((p) => p.id === id);
  const ins = [...st.events].sort((a, b) => a.t0 - b.t0).map((e) => {
    const labels = [
      ...e.tags.map((t) => ({ g: st.tagGroups.find((x) => x.tags.includes(t))?.name || "Etiket", t })),
      ...e.players.map((id) => { const p = pl(id); return { g: "Oyuncu", t: p ? pkey(p) : id }; }),
      ...(e.note ? [{ g: "Not", t: e.note }] : []),
    ];
    return `  <instance>\n   <ID>${e.id}</ID>\n   <start>${fmt(e.t0)}</start>\n   <end>${fmt(e.t1)}</end>\n   <time>${fmt(e.t)}</time>\n   <code>${esc(name(e.cat))}</code>\n` +
      labels.map((l) => `   <label><group>${esc(l.g)}</group><text>${esc(l.t)}</text></label>\n`).join("") + `  </instance>\n`;
  }).join("");
  const rows = st.buttons.map((b) => `  <row>\n   <code>${esc(b.name)}</code>\n   <R>${to16(b.color, 0)}</R><G>${to16(b.color, 1)}</G><B>${to16(b.color, 2)}</B>\n  </row>\n`).join("");
  const roster = st.roster.map((p) => `  <player><team>${p.team}</team><no>${p.no}</no><name>${esc(p.name)}</name><pos>${esc(p.pos)}</pos></player>\n`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<file>\n <SESSION_INFO>\n  <start_time>0</start_time>\n  <video>${esc(videoName)}</video>\n  <generator>Taktik Alan Çizici</generator>\n </SESSION_INFO>\n <ALL_INSTANCES>\n${ins} </ALL_INSTANCES>\n <ROWS>\n${rows} </ROWS>\n <ROSTER>\n${roster} </ROSTER>\n</file>\n`;
}

interface XNode { name: string; text: string; kids: XNode[] }
/** Küçük, hoşgörülü XML ayrıştırıcı (özellik ve ad alanı gerektirmez); DOMParser olmayan ortamlarda da (Vitest, Electron ana süreç) çalışır. */
export function parseXml(src: string): XNode {
  const root: XNode = { name: "#root", text: "", kids: [] }; const stack = [root]; const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([A-Za-z_][\w.:-]*)([^>]*?)(\/?)>|([^<]+)/g; let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[3]) {
      if (m[2]) { if (stack.length > 1) stack.pop(); }
      else { const n: XNode = { name: m[3], text: "", kids: [] }; top.kids.push(n); if (!m[5]) stack.push(n); }
    } else if (m[6]) top.text += unesc(m[6]);
  }
  return root;
}
const kid = (n: XNode, name: string) => n.kids.find((k) => k.name.toLowerCase() === name.toLowerCase());
const kids = (n: XNode | undefined, name: string) => (n ? n.kids.filter((k) => k.name.toLowerCase() === name.toLowerCase()) : []);
const txt = (n: XNode | undefined) => (n ? n.text.trim() : "");

export function importXml(text: string, st: CodeState): Imported {
  const root = parseXml(text); const file = kid(root, "file"); if (!file) throw new Error("not-xml");
  const m = new Merger(st); const colors = new Map<string, string>();
  for (const row of kids(kid(file, "ROWS"), "row")) { const R = +txt(kid(row, "R")), G = +txt(kid(row, "G")), B = +txt(kid(row, "B")); colors.set(txt(kid(row, "code")), "#" + from16(R) + from16(G) + from16(B)); }
  for (const p of kids(kid(file, "ROSTER"), "player")) { const t = txt(kid(p, "team")) === "B" ? "B" : "A"; const id = m.player(t, +txt(kid(p, "no"))); const pp = m.roster.find((x) => x.id === id)!; pp.name = txt(kid(p, "name")); pp.pos = txt(kid(p, "pos")); }
  const events: CodeEvent[] = []; let seq = st.seq;
  for (const i of kids(kid(file, "ALL_INSTANCES"), "instance")) {
    const t0 = parseFloat(txt(kid(i, "start"))), t1 = parseFloat(txt(kid(i, "end"))); if (!isFinite(t0)) continue;
    const code = txt(kid(i, "code")); const tags: string[] = [], players: string[] = []; let note = "";
    for (const l of kids(i, "label")) {
      const g = txt(kid(l, "group")), t = txt(kid(l, "text"));
      if (g === "Oyuncu") { const p = parsePk(t); players.push(p ? m.player(p.team, p.no) : t); } else if (g === "Not") note = t; else if (t) tags.push(t);
    }
    const tt = parseFloat(txt(kid(i, "time")));
    events.push({ id: seq++, cat: m.cat(code, colors.get(code)), t: isFinite(tt) ? tt : t0, t0, t1: isFinite(t1) ? Math.max(t0, t1) : t0, tags, players, note });
  }
  return { events, buttons: m.buttons, roster: m.roster };
}
