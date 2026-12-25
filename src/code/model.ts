// Kodlama modeli (Faz 3a): düğme şablonu, olaylar, kadro, süzgeç. Saf fonksiyonlar; DOM'a ve duruma bağlı değildir (Vitest ile test edilir).

export interface CodeButton {
  id: string; name: string; color: string;
  /** Tek karakterli kısayol tuşu ("" = yok). Küçük harf saklanır. */
  key: string;
  /** Ön süre (sn): olay, basıştan bu kadar önce başlar. */
  lead: number;
  /** Arka süre (sn): olay, basıştan (toggle'da kapanıştan) bu kadar sonra biter. */
  lag: number;
  /** moment: tek basış anlık olay. toggle: ilk basış başlatır, ikinci basış aralığı kapatır. */
  mode: "moment" | "toggle";
}
export interface TagGroup { id: string; name: string; tags: string[] }
export interface Player { id: string; team: "A" | "B"; no: number; name: string; pos: string }
export interface CodeEvent {
  id: number; cat: string;
  /** Basış anı (toggle için başlangıç basışı). */
  t: number;
  t0: number; t1: number;
  /** Toggle olayı henüz kapatılmadıysa true; t1 geçici olarak t + lag'dır. */
  open?: boolean;
  tags: string[]; players: string[]; note: string;
  /** Otomatik kodlamanın ürettiği olayın ilk hali (kod|başlangıç|bitiş|etiketler|not). Değişmediyse otomatik silinebilir; elle düzeltilen olaylar korunur. */
  auto?: string;
}
export interface CodeState {
  buttons: CodeButton[]; tagGroups: TagGroup[]; roster: Player[]; events: CodeEvent[]; seq: number;
}
export interface CodeFilter {
  cats: string[]; players: string[]; tags: string[];
  /** Veri matrisi hücresi: yalnızca bu olay kimlikleri (null = kapalı). */
  ids?: number[] | null;
}
export const emptyFilter = (): CodeFilter => ({ cats: [], players: [], tags: [], ids: null });
export const filterActive = (f: CodeFilter) => f.cats.length + f.players.length + f.tags.length > 0 || !!f.ids;

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Basış anı t için [t0, t1] aralığı: ön ve arka süre uygulanır, video süresiyle [0, dur] arasına kırpılır. */
export function intervalFor(t: number, lead: number, lag: number, dur: number): [number, number] {
  const hi = dur > 0 ? dur : Infinity;
  return [r3(clamp(t - Math.max(0, lead), 0, hi)), r3(clamp(t + Math.max(0, lag), 0, hi))];
}

/** Düğmeye basış. Anlık düğme her basışta yeni olay üretir. Toggle düğmede açık bir olay varsa onu kapatır, yoksa açar. */
export function press(st: CodeState, b: CodeButton, t: number, dur: number, armed?: { tags: string[]; players: string[] }): { ev: CodeEvent; closed: boolean } {
  if (b.mode === "toggle") {
    const open = st.events.find((e) => e.cat === b.id && e.open);
    if (open) {
      const end = Math.max(t, open.t);
      open.t1 = intervalFor(end, 0, b.lag, dur)[1]; open.open = false;
      return { ev: open, closed: true };
    }
  }
  const [t0, t1] = intervalFor(t, b.lead, b.lag, dur);
  const ev: CodeEvent = { id: st.seq++, cat: b.id, t: r3(t), t0, t1, tags: [...(armed?.tags || [])], players: [...(armed?.players || [])], note: "" };
  if (b.mode === "toggle") ev.open = true;
  st.events.push(ev);
  return { ev, closed: false };
}

/** Süzgeç: seçili kategori, oyuncu ve etiketlerden her grup içinde "ya da", gruplar arasında "ve". Boş grup = hepsi. */
export function matches(e: CodeEvent, f: CodeFilter): boolean {
  if (f.ids && !f.ids.includes(e.id)) return false;
  if (f.cats.length && !f.cats.includes(e.cat)) return false;
  if (f.players.length && !e.players.some((p) => f.players.includes(p))) return false;
  if (f.tags.length && !e.tags.some((x) => f.tags.includes(x))) return false;
  return true;
}
export const filterEvents = (evs: CodeEvent[], f: CodeFilter) => evs.filter((e) => matches(e, f));

/** Veri matrisi için sayım: satır kategorisi × sütun (etiket ya da oyuncu). */
export function countMatrix(evs: CodeEvent[], by: "tags" | "players"): { rows: Map<string, Map<string, number>>; cols: string[] } {
  const rows = new Map<string, Map<string, number>>(); const cols = new Set<string>();
  for (const e of evs) {
    const m = rows.get(e.cat) || new Map<string, number>(); rows.set(e.cat, m);
    for (const c of e[by]) { cols.add(c); m.set(c, (m.get(c) || 0) + 1); }
  }
  return { rows, cols: [...cols] };
}

// ---------- hazır futbol şablonu ----------
const b = (id: string, name: string, color: string, key: string, lead: number, lag: number, mode: CodeButton["mode"] = "moment"): CodeButton => ({ id, name, color, key, lead, lag, mode });
export const footballButtons = (): CodeButton[] => [
  b("pres", "Pres", "#ff9f1c", "1", 2, 0, "toggle"),
  b("top-kaybi", "Top kaybı", "#e63946", "2", 6, 3),
  b("top-kazanimi", "Top kazanımı", "#2ec4b6", "3", 6, 3),
  b("sut", "Şut", "#ffd60a", "4", 8, 4),
  b("korner", "Korner", "#9d4edd", "5", 5, 10),
  b("serbest-vurus", "Serbest vuruş", "#4cc9f0", "6", 5, 8),
  b("gecis-hs", "Geçiş H→S", "#06d6a0", "7", 3, 10),
  b("gecis-sh", "Geçiş S→H", "#ef476f", "8", 3, 10),
  b("duran-top", "Duran top", "#b5838d", "9", 5, 10),
  b("gol", "Gol", "#ffffff", "0", 10, 5),
];
export const footballTagGroups = (): TagGroup[] => [
  { id: "sonuc", name: "Sonuç", tags: ["Başarılı", "Başarısız"] },
  { id: "bolge", name: "Bölge", tags: ["Savunma", "Orta saha", "Hücum"] },
  { id: "koridor", name: "Koridor", tags: ["Sol", "Merkez", "Sağ"] },
];
export const newCodeState = (): CodeState => ({ buttons: footballButtons(), tagGroups: footballTagGroups(), roster: [], events: [], seq: 1 });

/** Kısayol çakışması: aynı tuşu kullanan başka düğme varsa onun adı. */
export function keyConflict(buttons: CodeButton[], id: string, key: string): string | null {
  if (!key) return null; const k = key.toLowerCase();
  const o = buttons.find((x) => x.id !== id && x.key === k); return o ? o.name : null;
}
export function slug(name: string, taken: Set<string>): string {
  const base = name.toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "kod";
  let id = base, n = 2; while (taken.has(id)) id = base + "-" + n++; return id;
}
export const playerLabel = (p: Player) => `${p.team === "A" ? "A" : "B"} ${p.no}${p.name ? " " + p.name : ""}`;
export const evDur = (e: CodeEvent) => e.t1 - e.t0;

// ---------- şablon JSON ----------
export interface TemplateFile { app: "taktik-alan-cizici"; kind: "code-template"; v: 1; buttons: CodeButton[]; tagGroups: TagGroup[] }
export const exportTemplate = (st: CodeState): string => JSON.stringify({ app: "taktik-alan-cizici", kind: "code-template", v: 1, buttons: st.buttons, tagGroups: st.tagGroups } satisfies TemplateFile, null, 1);
export function parseTemplate(text: string): { buttons: CodeButton[]; tagGroups: TagGroup[] } {
  const d = JSON.parse(text);
  if (!d || d.app !== "taktik-alan-cizici" || d.kind !== "code-template" || !Array.isArray(d.buttons)) throw new Error("not-template");
  const seen = new Set<string>();
  const buttons: CodeButton[] = d.buttons.map((x: Partial<CodeButton>, i: number) => {
    const name = String(x.name || "Kod " + (i + 1)); const id = slug(String(x.id || name), seen); seen.add(id);
    return { id, name, color: /^#[0-9a-f]{6}$/i.test(String(x.color)) ? String(x.color) : "#ffffff", key: String(x.key || "").slice(0, 1).toLowerCase(),
      lead: Math.max(0, +(x.lead as number) || 0), lag: Math.max(0, +(x.lag as number) || 0), mode: x.mode === "toggle" ? "toggle" : "moment" };
  });
  const tagGroups: TagGroup[] = (Array.isArray(d.tagGroups) ? d.tagGroups : []).map((g: Partial<TagGroup>, i: number) => ({ id: String(g.id || "g" + i), name: String(g.name || "Grup"), tags: (g.tags || []).map(String) }));
  return { buttons, tagGroups };
}
