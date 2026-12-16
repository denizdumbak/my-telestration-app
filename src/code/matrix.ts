// Veri matrisi (Faz 3b): kategori × etiket / oyuncu / etiket grubu (ör. bölge) sayım tablosu. Saf fonksiyonlar (Vitest ile test edilir).
import type { CodeEvent, CodeState } from "./model";
import { playerLabel } from "./model";

/** Eksen: kod kategorisi, oyuncu, tüm etiketler ya da tek bir etiket grubu ("grp:<id>", ör. bölge, koridor). */
export type Axis = "cat" | "player" | "tag" | `grp:${string}`;
export interface Item { v: string; label: string }
export const NONE = "";   // ekseninde değeri olmayan olaylar
export const NONE_LABEL = "(yok)";

export function axisList(st: CodeState): { axis: Axis; label: string }[] {
  return [{ axis: "cat", label: "Kod" }, { axis: "player", label: "Oyuncu" }, { axis: "tag", label: "Etiket (hepsi)" }, ...st.tagGroups.map((g) => ({ axis: `grp:${g.id}` as Axis, label: g.name }))];
}
export function valuesOf(ax: Axis, e: CodeEvent, st: CodeState): string[] {
  if (ax === "cat") return [e.cat];
  if (ax === "player") return e.players;
  if (ax === "tag") return e.tags;
  const g = st.tagGroups.find((x) => "grp:" + x.id === ax); return g ? e.tags.filter((t) => g.tags.includes(t)) : [];
}
export function labelOf(ax: Axis, v: string, st: CodeState): string {
  if (v === NONE) return NONE_LABEL;
  if (ax === "cat") return st.buttons.find((b) => b.id === v)?.name || v;
  if (ax === "player") { const p = st.roster.find((x) => x.id === v); return p ? playerLabel(p) : v; }
  return v;
}
/** Eksendeki değerlerin tanım sırası (kategori düğme sırası, oyuncu takım ve numara, etiket grup sırası). */
function order(ax: Axis, st: CodeState): string[] {
  if (ax === "cat") return st.buttons.map((b) => b.id);
  if (ax === "player") return [...st.roster].sort((a, b) => (a.team === b.team ? a.no - b.no : a.team < b.team ? -1 : 1)).map((p) => p.id);
  if (ax === "tag") return st.tagGroups.flatMap((g) => g.tags);
  return st.tagGroups.find((g) => "grp:" + g.id === ax)?.tags || [];
}
export interface Matrix {
  rowAxis: Axis; colAxis: Axis; rows: Item[]; cols: Item[];
  /** n[r][c]: hücredeki olay sayısı; ids[r][c]: olay kimlikleri. Bir olay birden çok etiket/oyuncu taşıyorsa birkaç hücrede sayılır. */
  n: number[][]; ids: number[][][]; rowTot: number[]; colTot: number[]; total: number; max: number;
}
export function buildMatrix(evs: CodeEvent[], rowAxis: Axis, colAxis: Axis, st: CodeState): Matrix {
  const cell = new Map<string, number[]>(), rv = new Set<string>(), cv = new Set<string>();
  for (const e of evs) {
    const rs = valuesOf(rowAxis, e, st), cs = valuesOf(colAxis, e, st);
    for (const r of rs.length ? rs : [NONE]) for (const c of cs.length ? cs : [NONE]) {
      rv.add(r); cv.add(c); const k = r + "\u0000" + c; const l = cell.get(k) || []; l.push(e.id); cell.set(k, l);
    }
  }
  const sortVals = (ax: Axis, set: Set<string>) => {
    const ord = order(ax, st), known = ord.filter((v) => set.has(v)), extra = [...set].filter((v) => v !== NONE && !ord.includes(v)), none = set.has(NONE) ? [NONE] : [];
    return [...known, ...extra, ...none];
  };
  const rows = sortVals(rowAxis, rv).map((v) => ({ v, label: labelOf(rowAxis, v, st) })), cols = sortVals(colAxis, cv).map((v) => ({ v, label: labelOf(colAxis, v, st) }));
  const ids = rows.map((r) => cols.map((c) => cell.get(r.v + "\u0000" + c.v) || []));
  const n = ids.map((row) => row.map((l) => l.length));
  const rowTot = rows.map((_, i) => new Set(ids[i].flat()).size), colTot = cols.map((_, j) => new Set(ids.flatMap((row) => row[j])).size);
  return { rowAxis, colAxis, rows, cols, n, ids, rowTot, colTot, total: new Set(evs.map((e) => e.id)).size, max: Math.max(0, ...n.flat()) };
}
const q = (s: string) => (/[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
/** CSV: ilk satır sütun başlıkları + Toplam; son satır sütun toplamları. Toplamlar benzersiz olay sayısıdır (çok etiketli olay hücre toplamından az sayılabilir). */
export function matrixCsv(m: Matrix, rowName: string, colName: string): string {
  const head = [`${rowName} \\ ${colName}`, ...m.cols.map((c) => c.label), "Toplam"].map(q).join(",");
  const lines = m.rows.map((r, i) => [q(r.label), ...m.n[i].map(String), String(m.rowTot[i])].join(","));
  lines.push([q("Toplam"), ...m.colTot.map(String), String(m.total)].join(","));
  return [head, ...lines].join("\r\n");
}
