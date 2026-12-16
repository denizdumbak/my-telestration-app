// Sağ paneldeki "Saha kalibrasyonu" bölümü: şablon seçici (küçük harita + liste), işaretli noktalar ve hataları, anahtar listesi.
import { S } from "../core/state";
import { $, el, field } from "./dom";
import { fmtT } from "../video/element";
import { snap } from "../core/history";
import { renderAll } from "../render/overlay";
import { pointErrors, solveKey, MIN_POINTS } from "../core/calib";
import { ensureDraft, deleteKeyAt, removePoint, resetCalibration, selectTemplatePoint, setPitchSize } from "../core/calib-edit";
import { FIFA_L, FIFA_W, SIZE_LIMITS, pitchLines, templatePoints } from "../core/pitch";
import { fmtNum } from "../render/measure";
import { seekUser } from "../video/stops";
import { markDirty } from "../export/project-io";

const NS = "http://www.w3.org/2000/svg";
const sv = (tag: string, attrs: Record<string, string | number>) => { const e = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, String(v))); return e; };

function miniMap(L: number, W: number, placed: Set<string>, sel: string | null) {
  const m = 5, svg = sv("svg", { viewBox: `${-m} ${-m} ${L + 2 * m} ${W + 2 * m}`, id: "calMap", role: "group", "aria-label": "Saha şablonu: kalibrasyon noktası seç", class: "calmap" });
  svg.append(sv("rect", { x: -m, y: -m, width: L + 2 * m, height: W + 2 * m, fill: "#1d3b25", rx: 2 }));
  pitchLines(L, W).forEach((ln) => svg.append(sv("polyline", { points: ln.map((p) => p.join(",")).join(" "), fill: "none", stroke: "rgba(255,255,255,.75)", "stroke-width": 0.35 })));
  templatePoints(L, W).forEach((tp) => {
    const on = sel === tp.id, done = placed.has(tp.id);
    const c = sv("circle", { cx: tp.pit[0], cy: tp.pit[1], r: on ? 2.1 : 1.55, fill: on ? "#FFD400" : done ? "#2EC4C6" : "#0d1411", stroke: on ? "#fff" : done ? "#fff" : "#FFD400", "stroke-width": 0.5, "data-id": tp.id, tabindex: 0, role: "button", "aria-label": tp.name + (done ? " (işaretli)" : "") });
    c.style.cursor = "pointer";
    const t = sv("title", {}); t.textContent = tp.name; c.append(t);
    const pick = () => { selectTemplatePoint(on ? null : tp.id); renderAll(); };
    c.addEventListener("click", pick); c.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter" || (e as KeyboardEvent).key === " ") { e.preventDefault(); pick(); } });
    svg.append(c);
  });
  return svg;
}

export function buildCalibPanel(box: HTMLElement) {
  const d = ensureDraft(), L = S.calib ? S.calib.L : S.calibSize[0], W = S.calib ? S.calib.W : S.calibSize[1];
  box.append(el("h2", {}, [document.createTextNode("Saha kalibrasyonu"), el("small", { text: S.videoMode ? `kare ${fmtT(d.t)}` : "görüntü" })]));
  box.append(el("p", { class: "muted", text: "Şablondan bir nokta seç, sonra görüntüde sahadaki aynı noktaya tıkla. En az 4 nokta gerekir (5+ olursa hata ölçülür). Noktalar aynı doğru üzerinde olmamalı. Işınlanan noktaları sürükleyerek düzeltebilirsin." }));

  // saha boyutu
  const num = (id: string, v: number, lo: number, hi: number) => { const i = el("input", { type: "number", id, min: lo, max: hi, step: "0.5", "aria-label": id === "calL" ? "Saha uzunluğu (m)" : "Saha genişliği (m)" }); i.value = String(v); return i; };
  const iL = num("calL", L, SIZE_LIMITS.minL, SIZE_LIMITS.maxL), iW = num("calW", W, SIZE_LIMITS.minW, SIZE_LIMITS.maxW);
  const apply = () => { const l = parseFloat(iL.value), w = parseFloat(iW.value); if (!isFinite(l) || !isFinite(w)) return; snap(); setPitchSize(l, w); markDirty(); renderAll(); };
  iL.addEventListener("change", apply); iW.addEventListener("change", apply);
  box.append(field("Saha boyutu (m)", el("div", { class: "times" }, [el("label", {}, [document.createTextNode("Uzunluk"), iL]), el("label", {}, [document.createTextNode("Genişlik"), iW])])));
  box.append(el("div", { class: "seg" }, ([["FIFA 105×68", FIFA_L, FIFA_W], ["100×64", 100, 64], ["110×70", 110, 70]] as [string, number, number][]).map(([lab, l, w]) => el("button", { type: "button", text: lab, "aria-pressed": String(Math.abs(L - l) < 0.01 && Math.abs(W - w) < 0.01), onclick: () => { snap(); setPitchSize(l, w); markDirty(); renderAll(); } }))));

  // şablon seçici
  const placed = new Set(d.pts.map((p) => p.id));
  box.append(el("p", { class: "muted", text: "Şablon (sol kale solda): noktaya tıkla" }));
  box.append(miniMap(L, W, placed, d.sel));
  const sel = el("select", { id: "calPoint", "aria-label": "Kalibrasyon noktası" });
  sel.append(el("option", { value: "", text: d.sel ? "— seçimi kaldır —" : "— nokta seç —" }));
  const groups = new Map<string, HTMLElement>();
  templatePoints(L, W).forEach((tp) => {
    let g = groups.get(tp.group); if (!g) { g = el("optgroup", { label: tp.group }); groups.set(tp.group, g); sel.append(g); }
    const o = el("option", { value: tp.id, text: (placed.has(tp.id) ? "✓ " : "") + tp.name }); if (d.sel === tp.id) (o as HTMLOptionElement).selected = true; g.append(o);
  });
  sel.addEventListener("change", () => { selectTemplatePoint((sel as HTMLSelectElement).value || null); renderAll(); });
  box.append(field("Nokta", sel));
  box.append(el("p", { id: "calHint", class: d.sel ? "calhint on" : "calhint", text: d.sel ? "Şimdi görüntüde bu noktaya tıkla (Esc: seçimi bırak)." : "Önce bir nokta seç." }));

  // işaretli noktalar ve hatalar
  const key = solveKey(d.pts, d.t), errs = key ? pointErrors(key) : [];
  const status = d.pts.length < MIN_POINTS ? `Noktalar: ${d.pts.length}/${MIN_POINTS}. Kalibrasyon için en az ${MIN_POINTS} nokta gerekli.`
    : !key ? "Çözülemedi: noktalar aynı doğru üzerinde ya da çok yakın. Farklı yerlerden nokta ekle."
    : d.pts.length === MIN_POINTS ? `Kalibrasyon hazır (4 nokta, hata ölçülemez). Doğrulamak için 5. bir nokta ekle.` : `Yeniden projeksiyon hatası: RMS ${fmtNum(key.rmse, 2)} piksel · sahada ${fmtNum(key.rmseM * 100, 0)} cm`;
  box.append(el("p", { id: "calStatus", class: key ? "calstat ok" : "calstat", text: status }));
  const ul = el("ul", { class: "calpts", id: "calPts" });
  d.pts.forEach((p, i) => {
    const tp = templatePoints(L, W).find((x) => x.id === p.id);
    const li = el("li", {}, [el("span", { class: "nm", text: `${i + 1}. ${tp ? tp.name : p.id}` }), el("span", { class: "er", text: key && d.pts.length > MIN_POINTS ? `${fmtNum(errs[i], 1)} px` : "" })]);
    li.append(el("button", { type: "button", class: "x", text: "✕", title: "Noktayı sil", "aria-label": "Noktayı sil", onclick: () => { snap(); removePoint(p.id); markDirty(); renderAll(); } }));
    ul.append(li);
  });
  box.append(ul);
  box.append(el("label", { class: "tog" }, [document.createTextNode("Saha çizgilerini göster"), (() => { const c = el("input", { type: "checkbox", id: "calLines" }); c.checked = S.calibLines; c.addEventListener("change", () => { S.calibLines = c.checked; renderAll(); }); return c; })()]));

  // anahtarlar
  if (S.calib && S.calib.keys.length) {
    box.append(el("h2", { class: "sub" }, [document.createTextNode("Kalibrasyon kareleri"), el("small", { text: String(S.calib.keys.length) })]));
    if (S.videoMode) box.append(el("p", { class: "muted", text: "Kamera hareket ediyorsa başka bir kareye gidip noktaları yeni konumlarına sürükle: her kare bir anahtar olur, aradaki kareler homografi ara değeriyle geçilir." }));
    const kl = el("ul", { class: "calkeys", id: "calKeys" });
    S.calib.keys.forEach((k) => {
      const here = Math.abs(k.t - d.t) < 1 / 60;
      const li = el("li", { class: here ? "on" : "" }, [el("span", { class: "nm", text: `${S.videoMode ? fmtT(k.t) : "Görüntü"} · ${k.pts.length} nokta` }), el("span", { class: "er", text: `${fmtNum(k.rmse, 2)} px` })]);
      if (S.videoMode) li.append(el("button", { type: "button", text: "Git", onclick: () => void seekUser(k.t) }));
      li.append(el("button", { type: "button", class: "x", text: "✕", title: "Bu kareyi sil", "aria-label": "Kalibrasyon karesini sil", onclick: () => { snap(); deleteKeyAt(k.t); markDirty(); renderAll(); } }));
      kl.append(li);
    });
    box.append(kl);
    box.append(el("div", { class: "acts2" }, [el("button", { type: "button", class: "del", id: "calClear", text: "Tüm kalibrasyonu sil", onclick: () => { snap(); resetCalibration(); markDirty(); renderAll(); } })]));
  }
  void $;
}
