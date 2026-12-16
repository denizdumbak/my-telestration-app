// Sağ paneldeki "Kod" sekmesi: kod düğmeleri (düzenlenebilir şablon), etiketler, kadro, süzgeç, seçili olay, içe/dışa aktarma.
import { S } from "../core/state";
import { $, el } from "../ui/dom";
import { toast } from "../ui/toast";
import { markDirty } from "../export/project-io";
import { platform } from "../platform";
import { fmtT, video } from "../video/element";
import { C, buttonById, deleteEvent, emitCode, eventById, onCodeChange, recordPress, replaceState } from "./store";
import { type CodeButton, type CodeEvent, countMatrix, exportTemplate, filterEvents, keyConflict, parseTemplate, playerLabel, slug } from "./model";
import { eventsToCsv, eventsToXml, importCsv, importXml } from "./io";
import { goTo } from "./rows";

const open = new Set<string>(["buttons", "tags", "players", "event", "roster", "filter"]);
function section(id: string, title: string, body: Node[], extra?: Node | null) {
  const d = el("details", { class: "csec", "data-sec": id }, [el("summary", {}, [document.createTextNode(title), extra || null]), ...body]) as HTMLDetailsElement;
  d.open = open.has(id); d.addEventListener("toggle", () => { if (d.open) open.add(id); else open.delete(id); });
  return d;
}
const num = (v: string, d = 0) => { const x = parseFloat(v.replace(",", ".")); return isFinite(x) ? Math.max(0, x) : d; };

// ---------- kod düğmeleri ----------
function pressBtn(b: CodeButton) {
  const r = recordPress(b);
  if (!r) toast(S.videoMode ? "Önce videoyu yükle" : "Kodlamak için bir video yükle");
  else toast(`${b.name} · ${fmtT(r.ev.t0)} – ${r.ev.open ? "açık" : fmtT(r.ev.t1)}`);
}
export { pressBtn };
function buttonsView() {
  const cnt = (id: string) => C.st.events.filter((e) => e.cat === id).length;
  const grid = el("div", { class: "cbtns" });
  C.st.buttons.forEach((b) => {
    const open_ = C.st.events.some((e) => e.cat === b.id && e.open);
    const bt = el("button", { type: "button", class: "cbtn" + (open_ ? " open" : ""), "data-code": b.id, title: `${b.name}${b.mode === "toggle" ? " (aç/kapat)" : ""} · ön ${b.lead} sn · arka ${b.lag} sn`, style: `--c:${b.color}` }, [
      el("i", { class: "dot" }), el("span", { class: "nm", text: b.name }), b.key ? el("kbd", { text: b.key.toUpperCase() }) : null, el("em", { text: String(cnt(b.id) || "") }),
    ]);
    bt.addEventListener("click", () => pressBtn(b)); grid.append(bt);
  });
  return grid;
}
function editView() {
  const box = el("div", { class: "cedit" });
  C.st.buttons.forEach((b, i) => {
    const name = el("input", { type: "text", value: b.name, "aria-label": "Kategori adı", maxlength: "30" }) as HTMLInputElement;
    name.addEventListener("change", () => { b.name = name.value.trim() || b.name; emitCode(); });
    const color = el("input", { type: "color", value: b.color, "aria-label": "Renk" }) as HTMLInputElement;
    color.addEventListener("input", () => { b.color = color.value; emitCode(); });
    const key = el("input", { type: "text", value: b.key.toUpperCase(), maxlength: "1", class: "keyin", "aria-label": "Kısayol tuşu", title: "Tuşa bas" }) as HTMLInputElement;
    key.addEventListener("keydown", (e) => {
      if (e.key === "Tab" || e.key === "Escape") return; e.preventDefault();
      const k = e.key === "Backspace" || e.key === "Delete" ? "" : e.key.length === 1 ? e.key.toLowerCase() : null; if (k == null) return;
      if (k === " ") return toast("Boşluk oynatma için ayrılmış");
      const c = keyConflict(C.st.buttons, b.id, k); if (c) { toast(`"${k.toUpperCase()}" zaten "${c}" için kullanılıyor`); return; }
      b.key = k; key.value = k.toUpperCase(); emitCode();
    });
    const lead = el("input", { type: "number", min: "0", step: "0.5", value: String(b.lead), "aria-label": "Ön süre (sn)", title: "Ön süre (sn)" }) as HTMLInputElement;
    lead.addEventListener("change", () => { b.lead = num(lead.value, b.lead); lead.value = String(b.lead); emitCode(); });
    const lag = el("input", { type: "number", min: "0", step: "0.5", value: String(b.lag), "aria-label": "Arka süre (sn)", title: "Arka süre (sn)" }) as HTMLInputElement;
    lag.addEventListener("change", () => { b.lag = num(lag.value, b.lag); lag.value = String(b.lag); emitCode(); });
    const mode = el("select", { "aria-label": "Basış türü" }, [el("option", { value: "moment", text: "Anlık" }), el("option", { value: "toggle", text: "Aç/kapat" })]) as HTMLSelectElement;
    mode.value = b.mode; mode.addEventListener("change", () => { b.mode = mode.value as CodeButton["mode"]; emitCode(); });
    const del = el("button", { type: "button", class: "ic sm del", title: "Kodu sil", "aria-label": "Kodu sil", text: "×" });
    del.addEventListener("click", () => {
      const n = C.st.events.filter((e) => e.cat === b.id).length;
      if (n && !confirmDel(`"${b.name}" kodu ve ${n} olayı silinsin mi?`)) return;
      C.st.events = C.st.events.filter((e) => e.cat !== b.id); C.st.buttons.splice(i, 1); emitCode();
    });
    box.append(el("div", { class: "crow", "data-code": b.id }, [name, color, key, el("div", { class: "lr" }, [el("label", {}, [document.createTextNode("ön sn"), lead]), el("label", {}, [document.createTextNode("arka sn"), lag])]), mode, del]));
  });
  box.append(el("button", { type: "button", id: "codeAdd", text: "+ Kod ekle", onclick: () => {
    const id = slug("kod", new Set(C.st.buttons.map((x) => x.id))); C.st.buttons.push({ id, name: "Yeni kod", color: "#8ecae6", key: "", lead: 5, lag: 5, mode: "moment" }); emitCode();
  } }));
  return box;
}
let confirmDel = (m: string) => window.confirm(m);
export const setConfirm = (f: (m: string) => boolean) => { confirmDel = f; };

// ---------- etiket ve oyuncu seçimi (seçili olaya ya da sonraki olaya) ----------
const target = () => eventById(C.sel);
function toggleIn(list: string[], v: string) { const i = list.indexOf(v); if (i >= 0) list.splice(i, 1); else list.push(v); }
function tagsView() {
  const ev = target(); const list = ev ? ev.tags : C.armed.tags;
  const box = el("div", { class: "ctags" }, [el("p", { class: "muted", text: ev ? "Seçili olaya etiket ekle/kaldır." : "Seçtiklerin sonraki olaya eklenir." })]);
  C.st.tagGroups.forEach((g, gi) => {
    const row = el("div", { class: "tgrp" }, [el("span", { class: "gn", text: g.name })]);
    g.tags.forEach((t, ti) => {
      const chip = el("button", { type: "button", class: "chip", "data-tag": t, "aria-pressed": String(list.includes(t)), text: t });
      chip.addEventListener("click", () => { toggleIn(list, t); emitCode(ev != null); if (!ev) rerender(); });
      row.append(chip);
      if (C.edit) row.append(el("button", { type: "button", class: "chipx", title: "Etiketi sil", "aria-label": "Etiketi sil", text: "×", onclick: () => { g.tags.splice(ti, 1); emitCode(); } }));
    });
    if (C.edit) {
      const add = el("input", { type: "text", class: "addtag", placeholder: "+ etiket", maxlength: "24", "aria-label": g.name + " grubuna etiket ekle" }) as HTMLInputElement;
      add.addEventListener("keydown", (e) => { if (e.key === "Enter" && add.value.trim()) { g.tags.push(add.value.trim()); emitCode(); } });
      row.append(add, el("button", { type: "button", class: "chipx", title: "Grubu sil", "aria-label": "Grubu sil", text: "⌫", onclick: () => { C.st.tagGroups.splice(gi, 1); emitCode(); } }));
    }
    box.append(row);
  });
  if (C.edit) {
    const ng = el("input", { type: "text", class: "addtag", id: "newGroup", placeholder: "+ etiket grubu (ör. Bölge)", maxlength: "24" }) as HTMLInputElement;
    ng.addEventListener("keydown", (e) => { if (e.key === "Enter" && ng.value.trim()) { C.st.tagGroups.push({ id: slug(ng.value, new Set(C.st.tagGroups.map((x) => x.id))), name: ng.value.trim(), tags: [] }); emitCode(); } });
    box.append(ng);
  }
  return box;
}
function playersView() {
  const ev = target(); const list = ev ? ev.players : C.armed.players;
  const box = el("div", { class: "cplayers" });
  if (!C.st.roster.length) { box.append(el("p", { class: "muted", text: "Kadro boş. Aşağıdaki Kadro bölümünden oyuncu ekle." })); return box; }
  (["A", "B"] as const).forEach((tm) => {
    const ps = C.st.roster.filter((p) => p.team === tm); if (!ps.length) return;
    const row = el("div", { class: "tgrp" }, [el("span", { class: "gn", text: "Takım " + tm })]);
    ps.sort((a, b) => a.no - b.no).forEach((p) => {
      const chip = el("button", { type: "button", class: "chip pl", "data-player": p.id, "aria-pressed": String(list.includes(p.id)), title: playerLabel(p), text: String(p.no) });
      chip.addEventListener("click", () => { toggleIn(list, p.id); emitCode(ev != null); if (!ev) rerender(); }); row.append(chip);
    });
    box.append(row);
  });
  return box;
}

// ---------- kadro ----------
function rosterView() {
  const box = el("div", { class: "croster" });
  (["A", "B"] as const).forEach((tm) => {
    const head = el("div", { class: "rh" }, [el("strong", { text: "Takım " + tm }), el("button", { type: "button", class: "sm", "data-add-player": tm, text: "+ Oyuncu", onclick: () => {
      const used = new Set(C.st.roster.filter((p) => p.team === tm).map((p) => p.no)); let no = 1; while (used.has(no)) no++;
      let id = tm + no, k = 2; const ids = new Set(C.st.roster.map((p) => p.id)); while (ids.has(id)) id = tm + no + "-" + k++;
      C.st.roster.push({ id, team: tm, no, name: "", pos: "" }); emitCode();
    } })]);
    box.append(head);
    C.st.roster.filter((p) => p.team === tm).sort((a, b) => a.no - b.no).forEach((p) => {
      const no = el("input", { type: "number", min: "0", max: "99", value: String(p.no), class: "pno", "aria-label": "Forma numarası" }) as HTMLInputElement;
      no.addEventListener("change", () => { p.no = Math.round(num(no.value, p.no)); emitCode(); });
      const nm = el("input", { type: "text", value: p.name, placeholder: "İsim", maxlength: "30", "aria-label": "İsim" }) as HTMLInputElement;
      nm.addEventListener("change", () => { p.name = nm.value.trim(); emitCode(); });
      const pos = el("input", { type: "text", value: p.pos, placeholder: "Poz.", maxlength: "4", class: "ppos", "aria-label": "Pozisyon" }) as HTMLInputElement;
      pos.addEventListener("change", () => { p.pos = pos.value.trim().toUpperCase(); emitCode(); });
      const del = el("button", { type: "button", class: "ic sm del", title: "Oyuncuyu sil", "aria-label": "Oyuncuyu sil", text: "×" });
      del.addEventListener("click", () => { C.st.roster = C.st.roster.filter((x) => x !== p); C.st.events.forEach((e) => { e.players = e.players.filter((x) => x !== p.id); }); emitCode(); });
      box.append(el("div", { class: "prow", "data-player": p.id }, [no, nm, pos, del]));
    });
  });
  return box;
}

// ---------- süzgeç ve veri sayımı ----------
function filterView() {
  const box = el("div", { class: "cfilter" });
  const fl = C.filter;
  const group = (title: string, items: { v: string; t: string }[], list: string[], attr: string) => {
    const row = el("div", { class: "tgrp" }, [el("span", { class: "gn", text: title })]);
    items.forEach((it) => { const c = el("button", { type: "button", class: "chip", [attr]: it.v, "aria-pressed": String(list.includes(it.v)), text: it.t }); c.addEventListener("click", () => { toggleIn(list, it.v); emitCode(false); rerender(); }); row.append(c); });
    box.append(row);
  };
  group("Kod", C.st.buttons.map((b) => ({ v: b.id, t: b.name })), fl.cats, "data-fcat");
  if (C.st.roster.length) group("Oyuncu", C.st.roster.map((p) => ({ v: p.id, t: `${p.team}${p.no}` })), fl.players, "data-fplayer");
  const tags = [...new Set(C.st.tagGroups.flatMap((g) => g.tags))]; if (tags.length) group("Etiket", tags.map((t) => ({ v: t, t })), fl.tags, "data-ftag");
  const n = filterEvents(C.st.events, fl).length, active = fl.cats.length + fl.players.length + fl.tags.length > 0;
  box.append(el("p", { class: "muted", id: "filterInfo", text: active ? `${n} / ${C.st.events.length} olay gösteriliyor` : `${C.st.events.length} olay` }));
  if (active) box.append(el("button", { type: "button", class: "sm", id: "filterClear", text: "Süzgeci temizle", onclick: () => { fl.cats = []; fl.players = []; fl.tags = []; emitCode(false); rerender(); } }));
  // olay listesi: tıklayınca o ana git
  const list = el("ul", { class: "evlist", id: "evList" });
  filterEvents(C.st.events, fl).sort((a, b) => a.t0 - b.t0).slice(0, 200).forEach((e) => {
    const b = buttonById(e.cat);
    const li = el("li", { class: C.sel === e.id ? "on" : "", "data-ev": e.id }, [el("i", { class: "dot", style: `background:${b?.color || "#fff"}` }), el("span", { text: `${fmtT(e.t0)} ${b?.name || e.cat}` }), el("em", { text: e.players.map((id) => { const p = C.st.roster.find((x) => x.id === id); return p ? p.no : id; }).join(" ") })]);
    li.addEventListener("click", () => { C.sel = e.id; emitCode(false); void goTo(e.t0); }); list.append(li);
  });
  box.append(list);
  return box;
}

// ---------- seçili olay ----------
function eventView(): Node | null {
  const e = eventById(C.sel); if (!e) return null;
  const sel = el("select", { "aria-label": "Kategori", id: "evCat" }, C.st.buttons.map((b) => el("option", { value: b.id, text: b.name }))) as HTMLSelectElement; sel.value = e.cat;
  sel.addEventListener("change", () => { e.cat = sel.value; emitCode(); });
  const ti = (key: "t0" | "t1", label: string) => {
    const i = el("input", { type: "number", step: "0.1", min: "0", id: "ev" + key, value: e[key].toFixed(2), "aria-label": label }) as HTMLInputElement;
    i.addEventListener("change", () => {
      const d = video.duration || Infinity, v = Math.min(d, num(i.value, e[key]));
      if (key === "t0") e.t0 = Math.min(v, e.t1); else { e.t1 = Math.max(v, e.t0); e.open = false; }
      emitCode();
    });
    return el("label", {}, [document.createTextNode(label), i]);
  };
  const note = el("input", { type: "text", id: "evNote", value: e.note, placeholder: "Not", maxlength: "200", "aria-label": "Not" }) as HTMLInputElement;
  note.addEventListener("change", () => { e.note = note.value; emitCode(false); markNote(); });
  return el("div", { class: "cev", id: "evDetail" }, [
    sel, el("div", { class: "times" }, [ti("t0", "Başlangıç (sn)"), ti("t1", "Bitiş (sn)")]), note,
    el("div", { class: "acts2" }, [el("button", { type: "button", text: "Olaya git", onclick: () => void goTo(e.t0) }), el("button", { type: "button", id: "evDel", class: "del", text: "Olayı sil", onclick: () => deleteEvent(e.id) })]),
  ]);
}
const markNote = () => markDirty();

// ---------- veri matrisi (salt sayım; 3b'de genişler) ve dosya işlemleri ----------
function matrixView(): Node {
  const by = "players" as const; const m = countMatrix(filterEvents(C.st.events, { cats: [], players: [], tags: C.filter.tags }), by);
  const wrap = el("div", { class: "cmatrix" });
  if (!m.cols.length) { wrap.append(el("p", { class: "muted", text: "Oyuncu ya da etiket eklenmiş olay yok." })); return wrap; }
  const t = el("table", { id: "matrix" }); const hr = el("tr", {}, [el("th")]);
  m.cols.forEach((c) => { const p = C.st.roster.find((x) => x.id === c); hr.append(el("th", { text: p ? `${p.team}${p.no}` : c, title: p ? playerLabel(p) : c })); }); t.append(hr);
  C.st.buttons.filter((b) => m.rows.has(b.id)).forEach((b) => {
    const tr = el("tr", {}, [el("th", { text: b.name })]);
    m.cols.forEach((c) => { const n = m.rows.get(b.id)!.get(c) || 0; const td = el("td", { text: n ? String(n) : "", "data-n": String(n) }); if (n) td.addEventListener("click", () => { C.filter.cats = [b.id]; C.filter.players = [c]; emitCode(false); rerender(); }); tr.append(td); });
    t.append(tr);
  }); wrap.append(t); return wrap;
}

function fileOps() {
  const csv = () => platform.deliverFile(`olaylar_${Date.now()}.csv`, "﻿" + eventsToCsv(C.st));
  const xml = () => platform.deliverFile(`olaylar_${Date.now()}.xml`, eventsToXml(C.st, S.videoName));
  const tpl = () => platform.deliverFile("kod_sablonu.json", exportTemplate(C.st));
  const inp = $("codeImport") as HTMLInputElement;
  const box = el("div", { class: "cfiles" }, [
    el("button", { type: "button", id: "expCsv", text: "CSV dışa", onclick: () => void csv() }),
    el("button", { type: "button", id: "expXml", text: "XML dışa", onclick: () => void xml() }),
    el("button", { type: "button", id: "expTpl", text: "Şablonu dışa", onclick: () => void tpl() }),
    el("button", { type: "button", id: "impBtn", text: "İçe aktar (CSV / XML / şablon)…", onclick: () => inp.click() }),
    el("button", { type: "button", id: "tplReset", text: "Hazır futbol şablonu", title: "Kodları ve etiketleri hazır futbol şablonuna döndürür, olaylar kalır", onclick: () => { import("./model").then((m) => { C.st.buttons = m.footballButtons(); C.st.tagGroups = m.footballTagGroups(); emitCode(); }); } }),
  ]);
  return box;
}
/** Seçilen dosyayı türüne göre içe aktarır: .csv / .xml olayları ekler, .json şablonu yükler. */
export async function importFile(f: File) {
  const text = await f.text(); const name = f.name.toLowerCase();
  try {
    if (name.endsWith(".json")) { const t = parseTemplate(text); C.st.buttons = t.buttons; C.st.tagGroups = t.tagGroups.length ? t.tagGroups : C.st.tagGroups; emitCode(); toast(`Şablon yüklendi: ${t.buttons.length} kod`); return; }
    const r = name.endsWith(".xml") ? importXml(text, C.st) : importCsv(text, C.st);
    C.st.buttons = r.buttons; C.st.roster = r.roster; C.st.events.push(...r.events); C.st.seq += r.events.length; emitCode();
    toast(`${r.events.length} olay içe aktarıldı`);
  } catch (_) { toast("Bu dosya okunamadı: olay CSV'si, XML ya da kod şablonu (JSON) bekleniyor"); }
}

// ---------- ana çizim ----------
let host: HTMLElement | null = null;
function rerender() {
  if (!host) return;
  const scrollTop = host.parentElement?.scrollTop || 0;
  const active = document.activeElement as HTMLElement | null;
  if (active && host.contains(active) && ["INPUT", "SELECT"].includes(active.tagName) && (active as HTMLInputElement).type !== "color") return;   // yazarken panel yeniden kurulmasın
  host.textContent = "";
  const editBtn = el("button", { type: "button", class: "sm", id: "codeEdit", "aria-pressed": String(C.edit), text: C.edit ? "Bitti" : "Düzenle", onclick: (e: Event) => { e.preventDefault(); C.edit = !C.edit; rerender(); } });
  host.append(
    el("div", { class: "cinfo" }, [el("span", { id: "codeStatus", text: S.videoMode ? `${C.st.events.length} olay` : "Kodlamak için video yükle" }), editBtn]),
    section("buttons", "Kod düğmeleri", [buttonsView(), C.edit ? editView() : el("p", { class: "muted", text: "Tuşa ya da düğmeye bas: olay ön/arka süreyle kaydedilir. Aç/kapat kodlarda ikinci basış aralığı kapatır." })]),
    section("tags", "Etiketler", [tagsView()]),
    section("players", "Oyuncular", [playersView()]),
  );
  const ev = eventView(); if (ev) host.append(section("event", "Seçili olay", [ev]));
  host.append(section("roster", "Kadro", [rosterView()]), section("filter", "Olaylar ve süzgeç", [filterView()]), section("matrix", "Veri sayımı (kod × oyuncu)", [matrixView()]));
  host.append(section("files", "İçe / dışa aktar", [fileOps()]));
  if (host.parentElement) host.parentElement.scrollTop = scrollTop;
}
export function initCodePanel() {
  host = $("codePanel");
  ($("codeImport") as HTMLInputElement).addEventListener("change", (e) => { const i = e.target as HTMLInputElement; const f = i.files?.[0]; if (f) void importFile(f); i.value = ""; });
  onCodeChange(rerender); rerender();
}
export const refreshCodePanel = rerender;
export type { CodeEvent };
