// Kodlama durumu (Faz 3a): tek paylaşılan nesne + değişiklik kancası. Panel, zaman çizelgesi satırları ve proje dosyası bunu kullanır.
import { S } from "../core/state";
import { video } from "../video/element";
import { markDirty } from "../export/project-io";
import { platform } from "../platform";
import { type CodeButton, type CodeEvent, type CodeFilter, type CodeState, emptyFilter, newCodeState, press } from "./model";

export const C = {
  st: newCodeState() as CodeState,
  filter: emptyFilter() as CodeFilter,
  /** Seçili olay kimliği. */
  sel: null as number | null,
  /** Sonraki olaya eklenecek etiket ve oyuncular (olay seçili değilken). */
  armed: { tags: [] as string[], players: [] as string[] },
  /** Yapışkan seçim (Metrica "sticky descriptor"): etiket ve oyuncu seçimleri her zaman sonraki olaylara uygulanır ve basıştan sonra da kalır; Esc gerekmez. */
  sticky: false,
  /** Düğme düzenleme görünümü. */
  edit: false,
  /** Son kayıt: testler ve ölçüm için. */
  lastPress: null as { id: number; at: number } | null,
};
const subs = new Set<() => void>();
export const onCodeChange = (f: () => void) => { subs.add(f); };
export function emitCode(dirty = true) { if (dirty) markDirty(); subs.forEach((f) => f()); }

/** Kodlama için şu anki video zamanı; video yoksa null. */
export const codeNow = (): number | null => (S.videoMode ? (S.activeStop ? S.activeStop.t : video.currentTime) : null);
export const eventById = (id: number | null) => (id == null ? undefined : C.st.events.find((e) => e.id === id));
export const buttonById = (id: string) => C.st.buttons.find((b) => b.id === id);

/** Düğmeye basış: olayı oluşturur/kapatır. Video yüklü değilse null. */
export function recordPress(b: CodeButton): { ev: CodeEvent; closed: boolean } | null {
  const t = codeNow(); if (t == null) return null;
  const selEv = C.sticky ? undefined : eventById(C.sel);
  const r = press(C.st, b, t, video.duration || 0, selEv ? undefined : { tags: C.armed.tags, players: C.armed.players });
  if (!selEv && !C.sticky) { C.armed = { tags: [], players: [] }; }
  C.sel = r.ev.id; C.lastPress = { id: r.ev.id, at: performance.now() };
  emitCode();
  return r;
}
export function deleteEvent(id: number) {
  const i = C.st.events.findIndex((e) => e.id === id); if (i < 0) return;
  C.st.events.splice(i, 1); if (C.sel === id) C.sel = null; emitCode();
}
export function replaceState(next: Partial<CodeState> | null) {
  const d = newCodeState();
  C.st = { buttons: next?.buttons?.length ? next.buttons : d.buttons, tagGroups: next?.tagGroups || d.tagGroups, roster: next?.roster || [], events: next?.events || [], seq: next?.seq || 1 };
  C.st.seq = Math.max(C.st.seq, ...C.st.events.map((e) => e.id + 1), 1);
  C.sel = null; C.armed = { tags: [], players: [] }; C.filter = emptyFilter(); emitCode(false);
}
export function setSticky(on: boolean, persist = true) {
  C.sticky = on; if (persist) platform.prefs.set("tac-sticky", on ? "1" : "0"); emitCode(false);
}
export const clearArmed = () => { C.armed = { tags: [], players: [] }; emitCode(false); };
export const serializeCode = (): CodeState => JSON.parse(JSON.stringify(C.st));
