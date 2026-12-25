// Sağ paneldeki "Klipler" sekmesi: oynatma listeleri, klip oluşturma (olay, süzgeç, elle aralık), sürükle-bırak sıralama, ad/not/giriş-çıkış, dışa aktarma, sunum.
import { S } from "../core/state";
import { $, el } from "../ui/dom";
import { toast } from "../ui/toast";
import { fmtT, video } from "../video/element";
import { C, buttonById, codeNow, eventById, onCodeChange } from "../code/store";
import { filterEvents, type CodeEvent } from "../code/model";
import { goTo } from "../code/rows";
import { type Clip, type Playlist, TRANS_MAX, TRANS_MIN, CARD_MAX, CARD_MIN, clipFromEvent, makeClip, moveItem, newPlaylist, normRange, rangeIn, setCardSec, setTransSec, stopsIn } from "./model";
import { K, curList, emitClips, onClipsChange } from "./store";
import { type Quality, QUALITY_LABEL, X, exportEstimate, exportPlaylist, fmtBytes, fmtDur, loadExportPrefs, planOf, setExportPrefs } from "./export";

let host: HTMLElement | null = null;
/** Elle aralık: giriş ve çıkış işaretleri (kaynak saniyesi). */
const mark = { t0: null as number | null, t1: null as number | null };
const num = (v: string, d: number) => { const x = parseFloat(v.replace(",", ".")); return isFinite(x) ? x : d; };
const dur = () => video.duration || 0;
const fmtS = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} dk ${(s % 60).toFixed(0)} sn` : `${s.toFixed(1)} sn`);

// ---------- klip ekleme ----------
const evName = (e: CodeEvent) => `${buttonById(e.cat)?.name || e.cat} ${fmtT(e.t).replace(/^00:/, "")}`;
export function listOrNew(): Playlist { return curList() || newPlaylist(K.st); }
/** Olaylardan klip ekler (zamana göre sıralı). Eklenen klip sayısını döndürür. */
export function addEventsAsClips(evs: CodeEvent[], pl?: Playlist): number {
  if (!evs.length) return 0; const p = pl || listOrNew(); const d = dur();
  [...evs].sort((a, b) => a.t0 - b.t0).forEach((e) => p.clips.push(clipFromEvent(K.st, e, evName(e), d)));
  emitClips(); return evs.length;
}
function addFromSelected() {
  const e = eventById(C.sel); if (!e) { toast("Önce Kod sekmesinden ya da zaman çizelgesinden bir olay seç"); return; }
  addEventsAsClips([e]); toast("Klip eklendi: " + evName(e));
}
function addFromFilter() {
  const evs = filterEvents(C.st.events, C.filter); if (!evs.length) { toast("Süzgeçte olay yok"); return; }
  toast(`${addEventsAsClips(evs)} klip eklendi`);
}
function addFromRange() {
  const t = codeNow() ?? 0, a = mark.t0 ?? t, b = mark.t1 ?? Math.min(dur() || t + 5, t + 5);
  const p = listOrNew(); p.clips.push(makeClip(K.st, `Klip ${p.clips.length + 1}`, a, b, dur()));
  mark.t0 = mark.t1 = null; emitClips(); toast("Aralıktan klip eklendi");
}

// ---------- görünüm ----------
let dragFrom = -1;
function clipRow(pl: Playlist, c: Clip, i: number): HTMLElement {
  const nm = el("input", { type: "text", value: c.name, maxlength: "60", class: "cname", "aria-label": "Klip adı" }) as HTMLInputElement;
  nm.addEventListener("change", () => { c.name = nm.value.trim() || c.name; emitClips(); });
  const note = el("input", { type: "text", value: c.note, maxlength: "200", class: "cnote", placeholder: "Not", "aria-label": "Klip notu" }) as HTMLInputElement;
  note.addEventListener("change", () => { c.note = note.value; emitClips(); });
  const tin = (key: "t0" | "t1", label: string) => {
    const inp = el("input", { type: "number", step: "0.1", min: "0", value: c[key].toFixed(2), class: "t" + key, "aria-label": label }) as HTMLInputElement;
    inp.addEventListener("change", () => { const v = num(inp.value, c[key]); const [a, b] = normRange(key === "t0" ? v : c.t0, key === "t1" ? v : c.t1, dur()); c.t0 = a; c.t1 = b; emitClips(); });
    return el("label", {}, [document.createTextNode(label), inp]);
  };
  const setNow = (key: "t0" | "t1") => el("button", { type: "button", class: "sm", "data-now": key, title: key === "t0" ? "Giriş noktasını şimdiki an yap" : "Çıkış noktasını şimdiki an yap", text: key === "t0" ? "⇥ giriş" : "çıkış ⇤", onclick: () => {
    const t = codeNow(); if (t == null) return; const [a, b] = normRange(key === "t0" ? t : c.t0, key === "t1" ? t : c.t1, dur()); c.t0 = a; c.t1 = b; emitClips();
  } });
  const nStop = stopsIn(S.stops, c).length, nRange = rangeIn(S.rangeObjs as { t0?: number; t1?: number }[], c).length;
  const draw = el("input", { type: "checkbox", class: "cdraw", "aria-label": "Çizimleri dahil et" }) as HTMLInputElement; draw.checked = c.draw;
  draw.addEventListener("change", () => { c.draw = draw.checked; emitClips(); });
  const li = el("li", { class: "clip", draggable: "true", "data-id": c.id, "data-i": i }, [
    el("div", { class: "ch" }, [
      el("span", { class: "grip", title: "Sürükleyerek sırala", "aria-hidden": "true", text: "⋮⋮" }), el("b", { class: "no", text: String(i + 1) }), nm,
      el("button", { type: "button", class: "ic sm", "data-up": c.id, title: "Yukarı", "aria-label": "Yukarı taşı", text: "↑", onclick: () => { if (moveItem(pl.clips, i, i - 1)) emitClips(); } }),
      el("button", { type: "button", class: "ic sm", "data-down": c.id, title: "Aşağı", "aria-label": "Aşağı taşı", text: "↓", onclick: () => { if (moveItem(pl.clips, i, i + 1)) emitClips(); } }),
      el("button", { type: "button", class: "ic sm del", "data-del": c.id, title: "Klibi sil", "aria-label": "Klibi sil", text: "×", onclick: () => { pl.clips.splice(i, 1); emitClips(); } }),
    ]),
    note,
    el("div", { class: "ct" }, [tin("t0", "giriş"), tin("t1", "çıkış"), setNow("t0"), setNow("t1"), el("button", { type: "button", class: "sm", "data-go": c.id, title: "Klibin başına git", text: "▶ git", onclick: () => void goTo(c.t0) })]),
    el("div", { class: "cm" }, [el("span", { text: `${(c.t1 - c.t0).toFixed(1)} sn` }), el("span", { class: "links", title: "Aralıktaki durak ve aralık çizimleri klibe bağlıdır", text: `${nStop} durak · ${nRange} aralık çizimi` }), el("label", { class: "inl" }, [draw, document.createTextNode("çizimler dahil")])]),
  ]);
  li.addEventListener("dragstart", (e) => { dragFrom = i; li.classList.add("drag"); e.dataTransfer?.setData("text/plain", String(i)); if (e.dataTransfer) e.dataTransfer.effectAllowed = "move"; });
  li.addEventListener("dragend", () => { dragFrom = -1; li.classList.remove("drag"); host?.querySelectorAll(".over").forEach((x) => x.classList.remove("over")); });
  li.addEventListener("dragover", (e) => { if (dragFrom < 0) return; e.preventDefault(); li.classList.add("over"); });
  li.addEventListener("dragleave", () => li.classList.remove("over"));
  li.addEventListener("drop", (e) => { e.preventDefault(); li.classList.remove("over"); const f = dragFrom; dragFrom = -1; if (f >= 0 && moveItem(pl.clips, f, i)) emitClips(); });
  // yazı alanlarında sürükleme metin seçimini bozmasın
  [nm, note].forEach((x) => { x.draggable = false; x.addEventListener("pointerdown", () => { li.draggable = false; }); x.addEventListener("blur", () => { li.draggable = true; }); });
  return li;
}

/** Kalite, hız ve tahmini boyut/süre: uzun listelerde işlem yükünü ve dosya boyutunu önceden gösterir. */
function exportOpts(pl: Playlist): HTMLElement {
  const q = el("select", { id: "plQuality", "aria-label": "Çıktı kalitesi" }, (Object.keys(QUALITY_LABEL) as Quality[]).map((k) => el("option", { value: k, text: QUALITY_LABEL[k] }))) as HTMLSelectElement; q.value = X.quality;
  const fast = el("input", { type: "checkbox", id: "plFast", "aria-label": "Hızlı işle" }) as HTMLInputElement; fast.checked = X.fast;
  q.addEventListener("change", () => { setExportPrefs(q.value as Quality, fast.checked); emitClips(false); }); fast.addEventListener("change", () => { setExportPrefs(q.value as Quality, fast.checked); emitClips(false); });
  const e = exportEstimate(pl, S.cv.width, S.cv.height);
  return el("div", { class: "expopts" }, [
    el("div", { class: "row" }, [el("label", {}, [document.createTextNode("Kalite"), q])]),
    el("div", { class: "row" }, [el("label", { class: "inl", title: "H.264 MP4 videoda klipleri doğrudan çözer (gerçek zamandan hızlı, ölçülen ~5x); olmazsa otomatik gerçek zamanlı yönteme döner" }, [fast, document.createTextNode("Hızlı işle (doğrudan çöz)")])]),
    el("p", { class: "muted", id: "plEstimate", text: pl.clips.length ? `Tahmini dosya ~${fmtBytes(e.bytes)} · işlem ~${fmtDur(e.wallSec)}` : "" }),
  ]);
}

function rerender() {
  if (!host) return;
  const a = document.activeElement as HTMLElement | null;
  if (a && host.contains(a) && ["INPUT", "SELECT"].includes(a.tagName) && (a as HTMLInputElement).type !== "checkbox") {
    a.addEventListener("blur", () => setTimeout(rerender, 0), { once: true });   // yazarken panel yeniden kurulmasın; odak bırakılınca tazelenir
    return;
  }
  const scroll = host.parentElement?.scrollTop || 0; host.textContent = "";
  const pl = curList();
  // liste seçimi
  const sel = el("select", { id: "plSel", "aria-label": "Oynatma listesi" }, K.st.lists.map((l) => el("option", { value: l.id, text: `${l.name} (${l.clips.length})` }))) as HTMLSelectElement;
  if (pl) sel.value = String(pl.id);
  sel.addEventListener("change", () => { K.st.active = +sel.value; emitClips(false); });
  const rename = el("button", { type: "button", id: "plRename", class: "sm", text: "Ad", title: "Listeyi yeniden adlandır", onclick: () => { if (!pl) return; const n = window.prompt("Liste adı", pl.name); if (n && n.trim()) { pl.name = n.trim(); emitClips(); } } });
  const del = el("button", { type: "button", id: "plDel", class: "sm del", text: "Sil", title: "Listeyi sil (klipler silinir, olaylar kalır)", onclick: () => { if (!pl) return; if (pl.clips.length && !window.confirm(`"${pl.name}" ve ${pl.clips.length} klibi silinsin mi?`)) return; K.st.lists = K.st.lists.filter((l) => l !== pl); K.st.active = K.st.lists[0]?.id ?? null; emitClips(); } });
  host.append(el("div", { class: "plbar" }, [sel, el("button", { type: "button", id: "plNew", class: "sm", text: "+ Liste", onclick: () => { newPlaylist(K.st); emitClips(); } }), pl ? rename : null, pl ? del : null]));

  // klip ekleme
  const nSel = eventById(C.sel) ? 1 : 0, nFil = filterEvents(C.st.events, C.filter).length;
  const tNow = codeNow();
  host.append(el("div", { class: "cadd" }, [
    el("div", { class: "row" }, [
      el("button", { type: "button", id: "clipFromSel", text: "Seçili olaydan", ...(nSel ? {} : { "aria-disabled": "true" }), onclick: addFromSelected }),
      el("button", { type: "button", id: "clipFromFilter", text: `Süzgeçtekilerden (${nFil})`, title: "Kod sekmesindeki süzgeçten geçen tüm olaylar", onclick: addFromFilter }),
    ]),
    el("div", { class: "row rng" }, [
      el("button", { type: "button", id: "markIn", class: "sm", text: mark.t0 == null ? "Giriş işareti" : "Giriş " + fmtT(mark.t0), onclick: () => { const t = codeNow(); if (t != null) { mark.t0 = t; rerender(); } } }),
      el("button", { type: "button", id: "markOut", class: "sm", text: mark.t1 == null ? "Çıkış işareti" : "Çıkış " + fmtT(mark.t1), onclick: () => { const t = codeNow(); if (t != null) { mark.t1 = t; rerender(); } } }),
      el("button", { type: "button", id: "clipFromRange", text: "Aralıktan klip", title: "Giriş/çıkış işaretlerinden (yoksa şimdiki andan 5 sn) klip ekler", onclick: addFromRange }),
    ]),
    !S.videoMode ? el("p", { class: "muted", text: "Klip çıkarmak için bir video yükle." }) : tNow == null ? null : null,
  ]));

  // klipler
  const ul = el("ul", { class: "cliplist", id: "clipList" });
  if (pl) pl.clips.forEach((c, i) => ul.append(clipRow(pl, c, i)));
  host.append(pl && pl.clips.length ? ul : el("p", { class: "muted empty", id: "clipEmpty", text: pl ? "Bu listede klip yok. Bir olay seç ve \"Seçili olaydan\" düğmesine bas, ya da süzgeçteki olayları topluca ekle." : "Henüz oynatma listesi yok. \"+ Liste\" ile başla." }));

  // geçiş, başlık kartı, dışa aktarma, sunum
  if (pl) {
    const plan = planOf(pl);
    const trans = el("select", { id: "plTrans", "aria-label": "Klipler arası geçiş" }, [el("option", { value: "cut", text: "Kesme (geçişsiz)" }), el("option", { value: "fade", text: "Solma (siyaha)" })]) as HTMLSelectElement; trans.value = pl.trans;
    trans.addEventListener("change", () => { pl.trans = trans.value as Playlist["trans"]; emitClips(); });
    const ts = el("input", { type: "number", id: "plTransSec", min: String(TRANS_MIN), max: String(TRANS_MAX), step: "0.1", value: String(pl.transSec), "aria-label": "Geçiş süresi (sn)", ...(pl.trans === "cut" ? { disabled: "" } : {}) }) as HTMLInputElement;
    ts.addEventListener("change", () => { setTransSec(pl, num(ts.value, pl.transSec)); emitClips(); });
    const cards = el("input", { type: "checkbox", id: "plCards", "aria-label": "Başlık kartı" }) as HTMLInputElement; cards.checked = pl.cards;
    cards.addEventListener("change", () => { pl.cards = cards.checked; emitClips(); });
    const cs = el("input", { type: "number", id: "plCardSec", min: String(CARD_MIN), max: String(CARD_MAX), step: "0.5", value: String(pl.cardSec), "aria-label": "Kart süresi (sn)", ...(pl.cards ? {} : { disabled: "" }) }) as HTMLInputElement;
    cs.addEventListener("change", () => { setCardSec(pl, num(cs.value, pl.cardSec)); emitClips(); });
    host.append(el("div", { class: "cset" }, [
      el("div", { class: "row" }, [el("label", {}, [document.createTextNode("Geçiş"), trans]), el("label", {}, [document.createTextNode("sn"), ts])]),
      el("div", { class: "row" }, [el("label", { class: "inl" }, [cards, document.createTextNode("Başlık kartı (klip adı + not)")]), el("label", {}, [document.createTextNode("sn"), cs])]),
      el("p", { class: "muted", id: "plTotal", "data-total": plan.total.toFixed(3), text: pl.clips.length ? `Toplam: ${fmtS(plan.total)} · ${pl.clips.length} klip` : "Toplam: 0 sn" }),
      exportOpts(pl),
    ]));
    host.append(el("div", { class: "cact" }, [
      el("button", { type: "button", id: "plExport", class: "primary", text: "MP4 dışa aktar", ...(pl.clips.length && S.videoMode ? {} : { disabled: "" }), onclick: () => void exportPlaylist(pl) }),
      el("button", { type: "button", id: "plPresent", text: "Sunuma başla", ...(pl.clips.length && S.videoMode ? {} : { disabled: "" }), onclick: () => document.querySelector<HTMLElement>(".modes [data-mode=present]")!.click() }),
    ]));
  }
  if (host.parentElement) host.parentElement.scrollTop = scroll;
}

export function initClipsPanel() {
  loadExportPrefs();
  const tab = $("tab-clips"); tab.textContent = ""; host = el("div", { class: "clipspanel", id: "clipsPanel" }); tab.append(host);
  onClipsChange(rerender);
  // seçili olay, süzgeç ve video durumu değişince düğme sayıları tazelensin
  onCodeChange(rerender);
  video.addEventListener("loadedmetadata", () => rerender());
  rerender();
}
export const refreshClipsPanel = rerender;
