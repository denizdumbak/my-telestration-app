// "Otomatik kodlama" bölümü (Kod sekmesi): olay verisi CSV'sinden toplu / topsuz oyun kliplerini ve 1-3. bölgeyi önerir; sonuç Kodla olayı olur.
import { S } from "../core/state";
import { el } from "../ui/dom";
import { toast } from "../ui/toast";
import { fmtT, video } from "../video/element";
import { C, emitCode } from "./store";
import { K, emitClips } from "../clips/store";
import { type ListOptions, buildAutoLists, installAutoLists, isAutoKind } from "../clips/auto-list";
import { type AutoClip, type AutoOptions, type MatchData, applyAuto, autoUntouched, clearAuto, clipsToEvents, defaultAutoOptions, forGame, parseMatchCsv, parseMatchHtml, periodReport, suggestClips } from "./auto";

const A = { data: null as MatchData | null, game: "", name: "", opt: defaultAutoOptions(), clips: null as AutoClip[] | null };
const L: ListOptions = { kinds: ["toplu-oyun", "topsuz-oyun"], zones: [], split: "one" };
const cur = () => (A.data ? forGame(A.data, A.game) : { events: [], teams: [] as string[] });
const nv = (s: string, d: number) => { const x = parseFloat(s.replace(",", ".")); return isFinite(x) ? x : d; };

export function autoView(rerender: () => void): Node {
  const box = el("div", { class: "cauto", id: "autoBox" });
  const inp = el("input", { type: "file", accept: ".csv,.html,.htm,text/csv,text/html", id: "autoFile", style: "display:none" }) as HTMLInputElement;
  inp.addEventListener("change", async () => {
    const f = inp.files?.[0]; if (!f) return;
    try {
      const text = await f.text(); const html = /\.html?$/i.test(f.name);
      const r = html ? parseMatchHtml(text) : parseMatchCsv(text); A.data = r; A.name = f.name; A.clips = null; A.game = r.games[0] || "";
      const t = forGame(r, A.game).teams; A.opt = { ...A.opt, team: t.includes(A.opt.team) ? A.opt.team : t[0] || "" };
      toast(`${r.events.length} olay okundu`);
    } catch (e) {
      const m = (e as Error).message;
      toast(m === "no-match-data" ? "Bu sayfada maç verisi (matchCentreData) yok. WhoScored maç sayfasını tarayıcıda tamamen yüklenince 'Farklı kaydet → Web sayfası, yalnızca HTML' ile kaydet" : "Olay dosyası okunamadı: WhoScored maç sayfası (.html) ya da period, minute, second, type, team, x, y sütunlu CSV bekleniyor");
    }
    inp.value = ""; rerender();
  });
  box.append(el("p", { class: "muted", text: "WhoScored maç sayfasını (tarayıcıda 'Farklı kaydet', yalnızca HTML) ya da olay CSV'sini (soccerdata) içe aktar. Takımı ve devre başlangıçlarını seç; toplu / topsuz oyun klipleri ve 1-3. bölge öneri olarak Kodla olaylarına eklenir. Sonuç kesin değil, olay satırlarında düzeltebilirsin." }),
    el("button", { type: "button", id: "autoImp", text: A.data ? `Olay verisi: ${A.name} (${A.data.events.length})` : "Maç sayfası (.html) ya da CSV seç…", onclick: () => inp.click() }), inp);
  const info = A.data?.info; if (info) box.append(el("p", { id: "autoMatch", class: "automatch", text: `${info.title}${info.score ? " · " + info.score : ""}${info.date ? " · " + info.date : ""}` }));
  if (A.data && A.data.games.length > 1) {
    const g = el("select", { id: "autoGame", "aria-label": "Maç" }, A.data.games.map((x) => el("option", { value: x, text: x }))) as HTMLSelectElement; g.value = A.game;
    g.addEventListener("change", () => { A.game = g.value; A.clips = null; const t = forGame(A.data!, A.game).teams; A.opt.team = t[0] || ""; rerender(); });
    box.append(el("label", { class: "arow" }, [document.createTextNode("Maç"), g]));
  }
  if (!A.data) return box;
  const o = A.opt;
  const row = (label: string, ...kids: Node[]) => el("label", { class: "arow" }, [document.createTextNode(label), ...kids]);
  const num = (id: string, v: number, set: (n: number) => void, step = "0.5") => { const i = el("input", { type: "number", id, step, min: "0", value: String(v) }) as HTMLInputElement; i.addEventListener("change", () => { set(nv(i.value, v)); A.clips = null; }); return i; };
  const team = el("select", { id: "autoTeam", "aria-label": "Analiz edilen takım" }, cur().teams.map((t) => el("option", { value: t, text: t }))) as HTMLSelectElement;
  team.value = o.team; team.addEventListener("change", () => { o.team = team.value; A.clips = null; });
  const off = (p: 1 | 2) => {
    const v = o.offset[p];
    const i = el("input", { type: "number", id: "autoOff" + p, step: "0.1", min: "0", placeholder: "işaretlenmedi", value: v == null ? "" : String(v) }) as HTMLInputElement;
    i.addEventListener("change", () => { const x = parseFloat(i.value.replace(",", ".")); if (isFinite(x) && x >= 0) o.offset[p] = x; else delete o.offset[p]; A.clips = null; });
    return el("span", { class: "inl" }, [i,
      el("button", { type: "button", class: "sm", id: "autoSet" + p, text: "Şu an", title: "Videonun şu anki anını bu devrenin başlama anı yap", onclick: () => { o.offset[p] = Math.round(video.currentTime * 10) / 10; A.clips = null; rerender(); } }),
      v != null ? el("button", { type: "button", class: "sm", id: "autoClr" + p, text: "×", title: "İşareti kaldır", "aria-label": "İşareti kaldır", onclick: () => { delete o.offset[p]; A.clips = null; rerender(); } }) : null]);
  };
  const inc = (k: "with" | "without", t: string) => { const c = el("input", { type: "checkbox", id: "autoInc" + k }) as HTMLInputElement; c.checked = o.include[k]; c.addEventListener("change", () => { o.include[k] = c.checked; A.clips = null; }); return el("label", { class: "inl" }, [c, document.createTextNode(t)]); };
  const rev = el("input", { type: "checkbox", id: "autoRev" }) as HTMLInputElement; rev.checked = o.zoneReverse; rev.addEventListener("change", () => { o.zoneReverse = rev.checked; A.clips = null; });
  const splitChk = () => { const c = el("input", { type: "checkbox", id: "autoSplit" }) as HTMLInputElement; c.checked = o.splitZones; c.addEventListener("change", () => { o.splitZones = c.checked; A.clips = null; }); return c; };
  box.append(
    row("Analiz edilen takım", team),
    row("1. devre başlangıcı (video sn)", off(1)), row("2. devre başlangıcı (video sn)", off(2)),
    el("div", { class: "inl" }, [inc("with", "Toplu oyun"), inc("without", "Topsuz oyun")]),
    row("Ön süre (sn)", num("autoLead", o.lead, (n) => { o.lead = n; })), row("Arka süre (sn)", num("autoLag", o.lag, (n) => { o.lag = n; })),
    row("Top kazanınca geçiş (sn)", num("autoTrans", o.transition, (n) => { o.transition = n; })), row("Birleştirme boşluğu (sn)", num("autoGap", o.mergeGap, (n) => { o.mergeGap = n; })),
    row("Bölge sınırları (0-100)", num("autoZ1", o.zoneCuts[0], (n) => { o.zoneCuts[0] = n; }, "1"), num("autoZ2", o.zoneCuts[1], (n) => { o.zoneCuts[1] = n; }, "1")),
    el("label", { class: "inl", title: "Varsayılan: 1. bölge kendi kale tarafı, 3. bölge hücum tarafı" }, [rev, document.createTextNode("1. bölge hücum tarafı olsun")]),
    el("label", { class: "inl", title: "Açıkken top bölge değiştirince yeni klip başlar; her klip tek bölgededir" }, [splitChk(), document.createTextNode("Bölge değişince klibi böl")]),
    row("En kısa bölge parçası (sn)", num("autoSeg", o.minSegment, (n) => { o.minSegment = n; })),
    el("button", { type: "button", id: "autoRun", text: "Önizle", onclick: () => { o.videoDuration = video.duration || 0; A.clips = suggestClips(cur().events, o); rerender(); } }),
  );
  const rep = periodReport(cur().events, o);
  box.append(...rep.warn.map((w) => el("p", { class: "muted warn", id: "autoWarn", text: "⚠ " + w })));
  if (rep.missing.length) box.append(el("p", { class: "muted", id: "autoMissing", text: `${rep.missing.map((p) => p + ". devre").join(", ")} işaretlenmedi: o devrenin klibi üretilmez. Videoyu devrenin başladığı ana getirip "Şu an" de.` }));
  if (A.clips) {
    const c = A.clips; const z = (k: "with" | "without") => [1, 2, 3].map((n) => c.filter((x) => x.kind === k && x.zone === n).length);
    const all = suggestClips(cur().events, { ...o, videoDuration: 0 }).length, out = all - c.length;
    const done = rep.periods.filter((p) => !rep.missing.includes(p)).map((p) => p + ". devre");
    box.append(el("p", { id: "autoSum", class: "muted", text: `${c.length} klip (${done.join(" + ") || "devre yok"}) · toplu ${z("with").join("/")} · topsuz ${z("without").join("/")} (1/2/3. bölge)` + (rep.missing.length ? ` · ${rep.missing.map((p) => p + ". devre").join(", ")} işaretlenmediği için eklenmedi` : "") + (out > 0 ? ` · ${out} klip video süresinin (${fmtT(video.duration || 0)}) dışında kaldı` : "") }));
    const list = el("ul", { class: "evlist", id: "autoList", style: "max-height:240px;overflow:auto" });
    c.forEach((x) => list.append(el("li", {}, [el("span", { text: `${fmtT(x.t0)}–${fmtT(x.t1)} ${x.kind === "with" ? "Toplu" : "Topsuz"}` }), el("em", { text: x.zone ? x.zone + ". bölge" : "?" })])));
    box.append(list, el("button", { type: "button", id: "autoApply", text: `${c.length} klibi Kodla olayı olarak ekle`, title: "Önceki dokunulmamış otomatik olaylar yenilenir; elle kodladıkların ve düzelttiklerin kalır", onclick: () => {
      const r = clipsToEvents(c, C.st); const res = applyAuto(C.st, r.events, r.buttons, r.tagGroups); A.clips = null; emitCode();
      toast(`${res.added} olay eklendi` + (res.removed ? `, ${res.removed} eski otomatik olay yenilendi` : "") + (res.skipped ? `, ${res.skipped} klip elle düzeltilmiş olayla çakıştığı için atlandı` : ""));
    } }));
    if (!S.videoMode) box.append(el("p", { class: "muted", text: "Klipleri eklemek için önce videoyu yükle." }));
  }
  // oynatma listesi: seçilen tür ve bölgeler, tek ya da ayrı listeler, tekrarsız klipler
  const nAutoAll = C.st.events.filter(isAutoKind).length;
  if (A.clips || nAutoAll) {
    const chk = (id: string, label: string, on: boolean, set: (v: boolean) => void) => { const c = el("input", { type: "checkbox", id }) as HTMLInputElement; c.checked = on; c.addEventListener("change", () => set(c.checked)); return el("label", { class: "inl" }, [c, document.createTextNode(label)]); };
    const tog = (arr: string[] | number[], v: string | number, on: boolean) => { const a = arr as (string | number)[]; const i = a.indexOf(v); if (on && i < 0) a.push(v); else if (!on && i >= 0) a.splice(i, 1); };
    const mode = el("select", { id: "listSplit", "aria-label": "Liste düzeni" }, [el("option", { value: "one", text: "Tek liste (maç sırasıyla)" }), el("option", { value: "kind", text: "Türe göre ayrı listeler" }), el("option", { value: "kind-zone", text: "Tür ve bölgeye göre ayrı listeler" })]) as HTMLSelectElement;
    mode.value = L.split; mode.addEventListener("change", () => { L.split = mode.value as ListOptions["split"]; });
    box.append(el("div", { class: "alist", id: "autoListBox" }, [
      el("strong", { text: "Oynatma listesi" }),
      el("div", { class: "inl" }, [chk("listWith", "Toplu", L.kinds.includes("toplu-oyun"), (v) => tog(L.kinds, "toplu-oyun", v)), chk("listWithout", "Topsuz", L.kinds.includes("topsuz-oyun"), (v) => tog(L.kinds, "topsuz-oyun", v))]),
      el("div", { class: "inl" }, [1, 2, 3].map((n) => chk("listZ" + n, n + ". bölge", L.zones.includes(n), (v) => tog(L.zones, n, v)))),
      el("p", { class: "muted", text: "Hiç bölge seçilmezse hepsi alınır. Ardışık kliplerde aynı saniyeler tekrar edilmez." }),
      mode,
      el("button", { type: "button", id: "autoToList", class: "primary", text: "Oynatma listesi oluştur", title: "Önizlemedeki klipleri Kodla olayı olarak ekler (gerekirse) ve seçime göre oynatma listesi kurar; önceki otomatik listeler yenilenir", onclick: () => {
        if (A.clips) { const r = clipsToEvents(A.clips, C.st); applyAuto(C.st, r.events, r.buttons, r.tagGroups); A.clips = null; emitCode(); }
        const b = buildAutoLists(K.st, C.st.events, L, video.duration || 0);
        if (!b.lists.length) { toast("Seçime uyan otomatik klip yok"); rerender(); return; }
        installAutoLists(K.st, b.lists); emitClips();
        const n = b.lists.reduce((a, l) => a + l.clips.length, 0);
        toast(`${b.lists.length} liste, ${n} klip, toplam ${Math.floor(b.total / 60)} dk ${Math.round(b.total % 60)} sn` + (b.trimmed > 0 ? ` · ${b.trimmed.toFixed(0)} sn tekrar çıkarıldı` : ""));
        document.querySelector<HTMLElement>(".tabs [data-tab=clips]")?.click();
      } }),
    ]));
  }
  const nAuto = C.st.events.filter((e) => autoUntouched(e) && !e.players.length).length, nKept = C.st.events.filter((e) => e.auto != null).length - nAuto;
  if (nAuto || nKept) {
    const clr = el("button", { type: "button", id: "autoClear", class: "sm", text: `Otomatik klipleri temizle (${nAuto})`, title: "Yalnızca dokunulmamış otomatik olaylar silinir; elle kodlanan ve elle düzeltilen olaylar kalır", onclick: () => { const n = clearAuto(C.st); emitCode(); toast(`${n} otomatik olay silindi`); } });
    if (!nAuto) (clr as HTMLButtonElement).disabled = true;
    box.append(clr); if (nKept) box.append(el("span", { class: "muted", text: ` ${nKept} elle düzeltilmiş otomatik olay korunuyor` }));
  }
  return box;
}
export type { AutoOptions };
