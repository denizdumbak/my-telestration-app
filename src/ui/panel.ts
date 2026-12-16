import { S } from "../core/state";
import { C } from "../code/store";
import { defaults, FONTS, GROUND_DEFAULT, SWATCHES, TYPE_NAMES } from "../core/constants";
import { col } from "../core/color";
import { deleteSelection, duplicate, moveLayer, ringOp, ringSw, select, selected } from "../core/model";
import { snap } from "../core/history";
import { render, renderAll } from "../render/overlay";
import { scheduleMask } from "../render/mask";
import { setTool } from "../tools/toolbar";
import { $, el, field } from "./dom";
import { emitScene } from "../core/hooks";
import type { Obj } from "../core/types";
import { isRange, MIN_LEN } from "../core/range";
import { KF_EPS, keysOf, removeKey, trackable } from "../core/track";
import { curTime, fmtT, video } from "../video/element";
import { toRange, toStop } from "../video/kinds";
import { insertKeyNow } from "../tools/track-edit";
import { markDirty } from "../export/project-io";
import { buildCalibPanel } from "./calib-panel";
import { pmOn, RING_RM } from "../core/geometry";
import { measureAngle, measureArea, measureDist, fmtNum } from "../render/measure";
import { hasCal } from "../core/calib";

// ================= panel =================
let propSnapTaken = false;
export const resetPropSnap = () => { propSnapTaken = false; };
type Target = Record<string, unknown>;

function targets(): Target[] {
  const list = selected();
  if (list.length) return list.every((o) => o.type === list[0].type) ? list : [];
  return defaults[S.tool] ? [defaults[S.tool]] : [];
}
function setProp(key: string, val: unknown, live?: boolean) {
  const list = selected(), ts = targets(); if (!ts.length) return;
  if (list.length && !propSnapTaken) { snap(); propSnapTaken = true; }
  ts.forEach((t) => (t[key] = val));
  if (list.length && list[0].type === S.tool && defaults[S.tool] && key !== "text") defaults[S.tool][key] = val;
  if (!live) propSnapTaken = false;
  render(); if (!live) { buildProps(); buildLayers(); }
}
function applyPreset(v: Record<string, unknown>) {
  const list = selected(); if (list.length) snap();
  targets().forEach((t) => Object.assign(t, v));
  if (list.length && list[0].type === S.tool) Object.assign(defaults[S.tool], v);
  renderAll();
}
const seg = (t: Target, key: string, opts: [unknown, string][]) => el("div", { class: "seg" }, opts.map(([v, lab]) => el("button", { type: "button", "aria-pressed": String(t[key] === v), text: lab, onclick: () => setProp(key, v) })));
function swatches(t: Target, key: string) {
  const box = el("div", { class: "sw" });
  SWATCHES.forEach(([v, lab]) => {
    const b = el("button", { type: "button", title: lab, "aria-label": lab, "aria-pressed": String(t[key] === v) });
    b.style.background = col(v);
    if (v.startsWith("@")) b.append(el("span", { class: "t", text: v[1] }));
    b.addEventListener("click", () => setProp(key, v));
    box.append(b);
  });
  const ci = el("input", { type: "color", title: "Özel renk", "aria-label": "Özel renk" });
  ci.value = /^#[0-9a-f]{6}$/i.test(col(t[key] as string)) ? col(t[key] as string) : "#ffffff";
  ci.addEventListener("input", (e) => setProp(key, (e.target as HTMLInputElement).value, true));
  ci.addEventListener("change", (e) => setProp(key, (e.target as HTMLInputElement).value));
  box.append(ci); return box;
}
function range(t: Target, key: string, min: number, max: number, step: number, fmt: (v: number) => string, fallback?: number): [HTMLInputElement, HTMLOutputElement] {
  const v = (t[key] != null ? t[key] : fallback) as number;
  const out = el("output", { text: fmt(v) });
  const r = el("input", { type: "range", min, max, step }); r.value = String(v);
  r.addEventListener("input", (e) => { const nv = +(e.target as HTMLInputElement).value; setProp(key, nv, true); out.textContent = fmt(nv); });
  r.addEventListener("change", () => { propSnapTaken = false; buildLayers(); });
  return [r, out];
}
function toggle(t: Target, key: string, label: string, fallback?: boolean) {
  const c = el("input", { type: "checkbox" }); c.checked = t[key] != null ? !!t[key] : !!fallback;
  c.addEventListener("change", (e) => setProp(key, (e.target as HTMLInputElement).checked));
  return el("label", { class: "tog" }, [document.createTextNode(label), c]);
}
function textBox(t: Target) {
  const ta = el("textarea", { rows: "2", id: "textInput", "aria-label": "Metin" }); ta.value = (t.text as string) || "";
  ta.addEventListener("input", (e) => setProp("text", (e.target as HTMLTextAreaElement).value, true));
  ta.addEventListener("change", () => { propSnapTaken = false; buildLayers(); });
  return ta;
}
/** Etiket metnini kadrodan doldurur: "(9) Ad Soyad". Kadro boşsa gösterilmez. */
function rosterPick() {
  if (!C.st.roster.length) return null;
  const s = el("select", { "aria-label": "Kadrodan oyuncu seç", id: "rosterPick" }, [el("option", { value: "", text: "Oyuncu seç…" }), ...[...C.st.roster].sort((a, b) => (a.team === b.team ? a.no - b.no : a.team < b.team ? -1 : 1)).map((p) => el("option", { value: p.id, text: `${p.team} · ${p.no}${p.name ? " " + p.name : ""}` }))]);
  s.addEventListener("change", (e) => {
    const p = C.st.roster.find((x) => x.id === (e.target as HTMLSelectElement).value); if (!p) return;
    const txt = `(${p.no})${p.name ? " " + p.name : ""}`; setProp("text", txt); const ta = document.getElementById("textInput") as HTMLTextAreaElement | null; if (ta) ta.value = txt;
    propSnapTaken = false; buildLayers();
  });
  return s;
}
function fontSel(t: Target) {
  const s = el("select", { "aria-label": "Yazı tipi" });
  FONTS.forEach((f) => { const op = el("option", { value: f, text: f }); if (t.font === f) op.selected = true; s.append(op); });
  s.addEventListener("change", (e) => setProp("font", (e.target as HTMLSelectElement).value)); return s;
}
const pct = (v: number) => Math.round(v * 100) + "%", px = (v: number) => (+v).toFixed(1).replace(".0", "");


/** Video modunda seçili çizimin türü (durak / aralık) ve aralığa özgü ayarlar: görünme süresi, animasyon, anahtar kareler. */
function kindBox(list: Obj[]): HTMLElement | null {
  if (!S.videoMode || !list.length) return null;
  const allRange = list.every(isRange), allStop = list.every((o) => !isRange(o)), one = list.length === 1 ? list[0] : null;
  const box = el("div", { class: "kindbox" + (allRange ? " range" : ""), id: "kindBox" });
  box.append(el("span", { class: "badge2", text: allRange ? "Aralık çizimi" : allStop ? "Durak çizimi" : "Karışık seçim" }));
  box.append(el("p", { text: allRange ? "Video oynarken ekranda kalır. Zaman çizelgesinde çubuğun kenarlarını sürükleyerek görünme aralığını ayarla." : allStop ? "Videoyu durağın karesinde dondurur ve yalnızca durak sürerken görünür (dondur ve anlat)." : "Durak ve aralık çizimleri bir arada seçili; türü değiştirmek için aynı türden seç." }));
  if (allRange || allStop) {
    const b = (label: string, on: boolean, act: () => void) => el("button", { type: "button", "aria-pressed": String(on), text: label, onclick: act });
    box.append(el("div", { class: "seg", id: "kindSeg" }, [b("Durak çizimi", allStop, () => { if (allRange) toStop(); }), b("Aralık çizimi", allRange, () => { if (allStop) toRange(); })]));
  }
  if (!allRange) return box;
  if (one) {
    const dur = video.duration || 0, ti = (key: "t0" | "t1") => {
      const i = el("input", { type: "number", step: "0.1", min: "0", "aria-label": key === "t0" ? "Başlangıç (sn)" : "Bitiş (sn)", id: "rng" + key }); i.value = one[key].toFixed(2);
      i.addEventListener("change", () => {
        const v = parseFloat(i.value); if (!isFinite(v)) { i.value = one[key].toFixed(2); return; }
        snap();
        if (key === "t0") one.t0 = Math.max(0, Math.min(one.t1 - MIN_LEN, v)); else one.t1 = Math.min(dur, Math.max(one.t0 + MIN_LEN, v));
        markDirty(); renderAll();
      });
      return i;
    };
    box.append(el("div", { class: "times" }, [el("label", {}, [document.createTextNode("Başlangıç (sn)"), ti("t0")]), el("label", {}, [document.createTextNode("Bitiş (sn)"), ti("t1")])]));
    box.append(el("p", { text: `Görünür: ${fmtT(one.t0)} – ${fmtT(one.t1)} · ${(one.t1 - one.t0).toFixed(1)} sn` }));
  }
  const an = el("input", { type: "checkbox", id: "rngAnim" }); an.checked = list.every((o) => o.anim !== false);
  an.addEventListener("change", () => { snap(); list.forEach((o) => { o.anim = an.checked; }); markDirty(); renderAll(); });
  box.append(el("label", { class: "tog", for: "rngAnim" }, [document.createTextNode("Giriş ve çıkış animasyonu"), an]));
  if (one && trackable(one)) {
    const n = keysOf(one).length, here = keysOf(one).find((k) => Math.abs(k.t - curTime()) < KF_EPS);
    box.append(el("p", { id: "kfInfo", text: n ? `Anahtar kareler: ${n}. Başka bir karede taşıyınca yeni anahtar kare oluşur; aradaki kareler yumuşakça geçilir.` : "Takip için: başka bir kareye git ve bu öğeyi taşı. Başlangıç konumu ve yeni konum anahtar kare olur." }));
    box.append(el("div", { class: "seg" }, ([["smooth", "Yumuşak (Catmull-Rom)"], ["linear", "Doğrusal"]] as [string, string][]).map(([v, lab]) => el("button", { type: "button", "aria-pressed": String((one.interp || "smooth") === v), text: lab, onclick: () => { snap(); one.interp = v; markDirty(); renderAll(); } }))));
    box.append(el("div", { class: "acts2" }, [
      el("button", { type: "button", id: "kfAdd", text: "◆ Anahtar kare ekle", title: "I", onclick: () => { insertKeyNow(); } }),
      el("button", { type: "button", id: "kfDel", text: "Bu kareyi sil", ...(here ? {} : { disabled: "" }), onclick: () => { if (here) { snap(); removeKey(one, here); markDirty(); renderAll(); } } }),
      el("button", { type: "button", id: "kfClear", text: "Takibi sil", ...(n ? {} : { disabled: "" }), onclick: () => { snap(); delete one.kf; markDirty(); renderAll(); } }),
    ]));
  } else if (one && one.type === "label" && one.anchor != null) box.append(el("p", { text: "Bağlı olduğu halkayı izler." }));
  else if (one && one.type === "link") box.append(el("p", { text: "Bağlı halkaları izler." }));
  else if (one && !trackable(one)) box.append(el("p", { text: "Konumu sabittir; yalnızca görünme aralığı ayarlanır. Takip: halka, spotlight, görüş." }));
  return box;
}

export function buildProps() {
  const box = $("props"); box.textContent = "";
  if (S.tool === "calib") { buildCalibPanel(box); return; }
  const list = selected(), ts = targets(), t = ts[0] as Obj | undefined;
  const multi = list.length > 1;
  const type = list.length ? list[0].type : (S.tool === "vision" ? "shape" : S.tool);
  let title: string;
  if (multi) title = ts.length ? `${list.length} ${TYPE_NAMES[type].toLowerCase()} seçili` : `${list.length} öğe seçili`;
  else if (list.length) title = `Seçili: ${type === "shape" && list[0].kind === "vision" ? "Görüş" : TYPE_NAMES[type]}`;
  else title = S.tool === "select" ? "Seçim" : `${TYPE_NAMES[S.tool]} ayarları`;
  box.append(el("h2", {}, [document.createTextNode(title), !list.length && S.tool !== "select" ? el("small", { text: "yeni çizimler" }) : null]));
  if (!t && !list.length) { box.append(el("p", { class: "muted", text: "Bir öğeye tıklayarak seç. Ctrl ya da Shift ile birden fazla öğe seçebilir, boş yerde sürükleyerek kutu seçimi yapabilirsin." })); return; }
  if (multi && !t) box.append(el("p", { class: "muted", text: "Farklı türde öğeler seçili. Birlikte taşıyabilir, çoğaltabilir, silebilir ya da katman sırasını değiştirebilirsin." }));
  const kb = kindBox(list); if (kb) box.append(kb);
  const F: HTMLElement[] = [];
  if (t) {
    if (type === "ring") {
      F.push(field("Stil", seg(t, "style", [["beyaz", "Beyaz"], ["dolgulu", "Dolgulu"], ["koyu", "Koyu"], ["ikiton", "İki ton"]])));
      F.push(field("Renk", swatches(t, "color")));
      let r: HTMLInputElement, out: HTMLOutputElement;
      if (pmOn(t as Obj)) { [r, out] = range(t, "rm", 0.5, 6, 0.1, (v) => fmtNum(v, 1) + " m", RING_RM); F.push(field("Yarıçap (metre)", r, out)); }
      else { [r, out] = range(t, "size", 10, 70, 1, px); F.push(field("Boyut", r, out)); }
      [r, out] = range(t, "op", 0, 1, 0.05, pct, ringOp(t)); F.push(field("Dolgu opaklığı", r, out));
      [r, out] = range(t, "sw", 0, 12, 0.5, px, ringSw(t)); F.push(field("Kenar kalınlığı", r, out));
    } else if (type === "area") {
      F.push(field("Hazır stil", el("div", { class: "seg" }, ([
        ["Koyu", { color: "#0F3D4A", pattern: "duz", op: 0.55 }], ["Camgöbeği", { color: "#2EC4C6", pattern: "duz", op: 0.45 }], ["Kırmızı taralı", { color: "#E53935", pattern: "tarali", op: 0.35 }],
      ] as [string, Record<string, unknown>][]).map(([lab, v]) => el("button", { type: "button", text: lab, onclick: () => applyPreset(v) })))));
      F.push(field("Dolgu rengi", swatches(t, "color")));
      F.push(field("Desen", seg(t, "pattern", [["duz", "Düz"], ["tarali", "Taralı"]])));
      const [r, out] = range(t, "op", 0.05, 0.95, 0.05, pct); F.push(field("Opaklık", r, out));
      F.push(toggle(t, "edge", "Kenar çizgisi"));
      if (t.edge) { const [r2, o2] = range(t, "ew", 1, 10, 0.5, px); F.push(field("Kenar kalınlığı", r2, o2)); F.push(field("Kenar rengi", swatches(t, "edgeColor"))); }
      if (!multi && list.length) F.push(el("p", { class: "muted", text: `${t.pts.length} köşe · + noktalarıyla köşe ekle, çift tıklayarak sil` }));
      F.push(toggle(t, "meas", "Alanı göster (m²)", false));
      if (t.meas) {
        if (!multi && list.length) { const m = measureArea(t as Obj); F.push(el("p", { id: "measInfo", class: m.calibrated ? "calstat ok" : "calstat", text: m.calibrated ? `Alan: ${m.text}` : "Kalibrasyon yok: alan piksel² olarak gösteriliyor. Saha kalibrasyonu yap." })); }
        const ti = el("input", { type: "text", id: "mlabel", maxlength: "40", placeholder: "İsteğe bağlı etiket", "aria-label": "Alan etiketi" }); ti.value = (t.mlabel as string) || "";
        ti.addEventListener("input", (e) => setProp("mlabel", (e.target as HTMLInputElement).value, true)); ti.addEventListener("change", () => { resetPropSnap(); buildLayers(); });
        F.push(field("Etiket", ti));
        const [rs, os] = range(t, "msize", 10, 40, 1, px, 18); F.push(field("Yazı boyutu", rs, os));
      }
    } else if (type === "arrow") {
      F.push(field("Renk", swatches(t, "color")));
      const [r, out] = range(t, "w", 1, 10, 0.5, px); F.push(field("Kalınlık", r, out));
      F.push(field("Çizgi", seg(t, "dashed", [[false, "Düz"], [true, "Kesikli"]])));
      F.push(field("Yol", seg(t, "curved", [[true, "Kavisli"], [false, "Düz"]])));
      F.push(field("Uç", seg(t, "head", [[true, "Oklu"], [false, "Oksuz"]])));
    } else if (type === "link") {
      F.push(field("Renk", swatches(t, "color")));
      const [r, out] = range(t, "w", 1, 8, 0.5, px); F.push(field("Kalınlık", r, out));
      F.push(field("Çizgi", seg(t, "dashed", [[false, "Düz"], [true, "Kesikli"]])));
    } else if (type === "label") {
      F.push(field("Stil", seg(t, "style", [["underline", "Altı çizgili"], ["box", "Koyu kutu"]])));
      if (!multi) { F.push(field("Metin", textBox(t))); const rp = rosterPick(); if (rp) F.push(field("Kadrodan", rp)); }
      F.push(field("Yazı rengi", swatches(t, "color")));
      if (t.style === "box") F.push(field("Kutu rengi", swatches(t, "boxColor")));
      const [r, out] = range(t, "size", 8, 48, 1, px); F.push(field("Boyut", r, out));
      F.push(field("Yazı tipi", fontSel(t)));
    } else if (type === "text") {
      if (!multi) F.push(field("Metin", textBox(t)));
      F.push(field("Yazı tipi", fontSel(t)));
      const [r, out] = range(t, "size", 10, 160, 1, px); F.push(field("Boyut", r, out));
      F.push(field("Renk", swatches(t, "color")));
      F.push(toggle(t, "bold", "Kalın"));
      F.push(toggle(t, "bg", "Arka plan kutusu"));
      if (t.bg) F.push(field("Kutu rengi", swatches(t, "bgColor")));
    } else if (type === "shape") {
      if (!(S.tool === "vision" && !list.length)) F.push(field("Tür", seg(t, "kind", [["rect", "Dikdörtgen"], ["ellipse", "Elips"], ["vision", "Görüş"]])));
      if (t.kind === "vision") {
        F.push(field("Biçim", seg(t, "form", [["silindir", "Silindir"], ["koni", "Koni"]])));
        if (pmOn(t as Obj)) { const [rb, ob] = range(t, "bwm", 1, 40, 0.5, (v) => fmtNum(v, 1) + " m", 8); F.push(field("Genişlik (metre)", rb, ob)); }
        else { const [rb, ob] = range(t, "bw", 6, 160, 1, px, 34); F.push(field("Genişlik", rb, ob)); }
        F.push(toggle(t, "scan", "Tarama dalgaları", false));
      }
      F.push(field("Dolgu rengi", swatches(t, "color")));
      const [r, out] = range(t, "op", 0, 1, 0.05, pct); F.push(field("Dolgu opaklığı", r, out));
      F.push(toggle(t, "stroke", "Kenar çizgisi"));
      if (t.stroke) { const [r2, o2] = range(t, "sw", 1, 10, 0.5, px); F.push(field("Kenar kalınlığı", r2, o2)); F.push(field("Kenar rengi", swatches(t, "strokeColor"))); }
    } else if (type === "spot") {
      F.push(field("Renk", swatches(t, "color")));
      let r: HTMLInputElement, out: HTMLOutputElement;
      if (pmOn(t as Obj)) { [r, out] = range(t, "rm", 0.4, 6, 0.1, (v) => fmtNum(v, 1) + " m", 1.2); F.push(field("Yarıçap (metre)", r, out)); }
      else { [r, out] = range(t, "size", 10, 80, 1, px); F.push(field("Genişlik", r, out)); }
      [r, out] = range(t, "h", 40, 700, 5, px, 230); F.push(field("Yükseklik", r, out));
      [r, out] = range(t, "op", 0.05, 0.9, 0.05, pct, 0.35); F.push(field("Işık yoğunluğu", r, out));
    } else if (type === "pen") {
      F.push(field("Renk", swatches(t, "color")));
      const [r, out] = range(t, "w", 1, 12, 0.5, px); F.push(field("Kalınlık", r, out));
    } else if (type === "dist" || type === "angle") {
      if (!multi && list.length) { const m = type === "dist" ? measureDist(t as Obj) : measureAngle(t as Obj); F.push(el("p", { id: "measInfo", class: m.calibrated ? "calstat ok" : "calstat", text: m.calibrated ? `${type === "dist" ? "Mesafe" : "Açı"}: ${m.text}` : `${m.text} · kalibrasyon yok, saha ölçüsü hesaplanamadı. Saha kalibrasyonu yap (C).` })); }
      else if (!hasCal()) F.push(el("p", { class: "calstat", text: "Kalibrasyon yok: ölçümler piksel cinsinden gösterilir." }));
      F.push(field("Renk", swatches(t, "color")));
      let [r, out] = range(t, "w", 1, 8, 0.5, px); F.push(field("Kalınlık", r, out));
      [r, out] = range(t, "size", 10, 40, 1, px, 17); F.push(field("Yazı boyutu", r, out));
      if (type === "dist") F.push(field("Çizgi", seg(t, "dashed", [[false, "Düz"], [true, "Kesikli"]])));
    } else if (type === "lens") {
      const [r, out] = range(t, "zoom", 2, 4, 0.5, (v) => "×" + fmtNum(v, v % 1 ? 1 : 0), 2.5); F.push(field("Büyütme", r, out));
      const [r2, o2] = range(t, "size", 25, 200, 1, px, 60); F.push(field("Daire boyutu", r2, o2));
      F.push(field("Kenar rengi", swatches(t, "color")));
      F.push(toggle(t, "badge", "Büyütme etiketi (×)", true));
      F.push(el("p", { class: "muted", text: "Büyüteç altındaki görüntüyü ve çizimleri büyütür; videoda aralık çizimi olarak oynarken kalır, MP4 ve PNG çıktısında görünür." }));
    } else if (type === "grid") {
      F.push(toggle(t, "z18", "18 bölge (6×3)", true));
      F.push(toggle(t, "ch5", "5 koridor (kanat, yarı alan, merkez)", false));
      F.push(toggle(t, "th3", "Üçte bir bölümleri", false));
      F.push(toggle(t, "labels", "Bölge adları", true));
      const [r, out] = range(t, "op", 0.05, 0.8, 0.05, pct, 0.25); F.push(field("Opaklık", r, out));
      F.push(field("Renk", swatches(t, "color")));
      F.push(el("p", { class: hasCal() ? "calstat ok" : "calstat", text: hasCal() ? "Izgara kalibrasyonla saha düzlemine oturuyor." : "Kalibrasyon yok: ızgara görüntüye düz oturtuldu. Perspektif için Saha kalibrasyonu yap (C)." }));
    }
    if (type !== "spot" && type !== "dist" && type !== "angle" && type !== "lens") F.push(toggle(t, "ground", "Yerde (oyuncuların altında)", GROUND_DEFAULT[type]));
  }
  F.forEach((f) => box.append(f));
  if (list.length) {
    box.append(el("div", { class: "acts" }, [
      el("button", { type: "button", text: "Çoğalt", title: "Ctrl+D", onclick: duplicate }),
      el("button", { type: "button", text: "Öne", onclick: () => moveLayer("up") }),
      el("button", { type: "button", text: "Arkaya", onclick: () => moveLayer("down") }),
      el("button", { type: "button", class: "del", text: "Sil", title: "Del", onclick: deleteSelection }),
    ]));
  }
}
export function describe(o: Obj) {
  if (o.type === "label" || o.type === "text") return `${TYPE_NAMES[o.type]}: ${(o.text || "").split("\n")[0] || "boş"}`;
  if (o.type === "area" && o.meas) return `Alan ölçümü · ${measureArea(o).text}`;
  if (o.type === "area") return `Alan · ${o.pts.length} köşe`;
  if (o.type === "ring") return `Halka · ${o.color === "@A" ? "Takım A" : o.color === "@B" ? "Takım B" : o.style}`;
  if (o.type === "spot") return "Spotlight";
  if (o.type === "dist") return `Mesafe · ${measureDist(o).text}`;
  if (o.type === "angle") return `Açı · ${measureAngle(o).text}`;
  if (o.type === "lens") return `Büyüteç · ×${o.zoom || 2.5}`;
  if (o.type === "grid") return `Saha ızgarası · ${[o.z18 && "18 bölge", o.ch5 && "5 koridor", o.th3 && "üçte bir"].filter(Boolean).join(", ") || "kapalı"}`;
  if (o.type === "shape" && o.kind === "vision") return `Görüş · ${o.form || "silindir"}`;
  return TYPE_NAMES[o.type];
}
export function buildLayers() {
  const ul = $("layers"); ul.textContent = "";
  $("layerCount").textContent = S.objects.length ? S.objects.length + " öğe" : "";
  emitScene();
  if (!S.objects.length) { ul.append(el("li", { class: "muted", text: "Henüz çizim yok" })); return; }
  const order = [...S.objects].reverse();
  order.forEach((o) => {
    const dot = el("span", { class: "dot" }); dot.style.background = col(o.color || "#fff");
    const li = el("li", { class: S.selIds.has(o.id) ? "on" : "" }, [dot, el("span", { class: "nm", text: describe(o) })]);
    li.addEventListener("click", (e) => {
      if (S.tool !== "select") setTool("select");
      if (e.shiftKey && S.lastLayerClick != null) {
        const a = order.findIndex((x) => x.id === S.lastLayerClick), b = order.findIndex((x) => x.id === o.id);
        if (a >= 0) { if (!(e.ctrlKey || e.metaKey)) S.selIds = new Set(); order.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((x) => S.selIds.add(x.id)); S.selV = -1; }
      } else { select(o.id, e.ctrlKey || e.metaKey); S.lastLayerClick = o.id; }
      renderAll();
    });
    ul.append(li);
  });
}
export function syncTeams() { ($("teamA") as HTMLInputElement).value = S.teams.A; ($("teamB") as HTMLInputElement).value = S.teams.B; }
export function syncSens() { ($("sens") as HTMLInputElement).value = String(S.sens); $("sensOut").textContent = String(S.sens); }

/** Sağ paneldeki sabit kontrollerin (takım renkleri, yerde görünüm) olaylarını bağlar. */
export function initPanel() {
  (["A", "B"] as const).forEach((k) => {
    const inp = $("team" + k) as HTMLInputElement;
    inp.addEventListener("focus", () => snap());
    inp.addEventListener("input", (e) => { S.teams[k] = (e.target as HTMLInputElement).value; render(); });
    inp.addEventListener("change", () => { buildProps(); buildLayers(); });
  });
  $("keyOn").addEventListener("change", (e) => { S.keyOn = (e.target as HTMLInputElement).checked; render(); });
  syncSens();
  $("sens").addEventListener("input", (e) => { S.sens = +(e.target as HTMLInputElement).value; $("sensOut").textContent = String(S.sens); scheduleMask(); });
  $("maskShow").addEventListener("change", (e) => { S.maskShow = (e.target as HTMLInputElement).checked; render(); });
}
