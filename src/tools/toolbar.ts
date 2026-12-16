import { S } from "../core/state";
import { HINTS, ICONS, TOOLS, TOOL_GROUPS } from "../core/constants";
import { $ } from "../ui/dom";
import { finishArea, isAreaTool } from "../core/model";
import { addGrid, cancelAngle } from "./measure-tools";
import { showTab } from "../ui/layout";
import { renderAll } from "../render/overlay";
import { closeMenu, openMenu, type MenuItem } from "../ui/menu";
import type { ToolId } from "../core/types";

export function hintText(t: string) {
  if (S.videoMode && !S.activeStop) return S.drawKind === "range" ? "Aralık çizimi: bir araç seçip çiz, süresini zaman çizelgesinden ayarla · R: durak çizimine geç · Boşluk: önizle · ←/→: kare kare" : "Çizmek istediğin karede dur, bir araç seçip çiz: o kare durak olur · R: aralık çizimine geç · Boşluk: önizle · ←/→: kare kare";
  return HINTS[t];
}
const toolInfo = (id: ToolId) => TOOLS.find((x) => x[0] === id)!;
const svg = (id: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[id]}</svg>`;
/** Her grupta en son kullanılan araç (grup düğmesinin simgesi). */
const lastInGroup: Record<string, ToolId> = {};

/** Odak modunun düz araç listesi (#tools) ve yeni arayüzün gruplu araç çubuğu (#toolbar). */
export function buildTools() {
  const nav = $("tools");
  TOOLS.forEach(([id, name, key]) => {
    const b = document.createElement("button"); b.type = "button"; b.dataset.tool = id;
    b.title = `${name} (${key})`; b.setAttribute("aria-label", name);
    b.innerHTML = `${svg(id)}<span class="k">${key}</span>`;
    b.addEventListener("click", () => setTool(id));
    nav.append(b);
  });
  buildGroups();
}

function groupItems(g: (typeof TOOL_GROUPS)[number]): MenuItem[] {
  const items: MenuItem[] = g.tools.map((id) => { const [, name, key] = toolInfo(id); return { label: name, key, icon: ICONS[id], checked: S.tool === id, act: () => setTool(id) }; });
  if (g.actions) { items.push({ sep: true }); g.actions.forEach((a) => items.push({ label: a.label, key: a.key, icon: ICONS[a.icon], act: () => addGrid() })); }
  return items;
}

function buildGroups() {
  const bar = $("toolbar"); bar.textContent = "";
  TOOL_GROUPS.forEach((g, gi) => {
    if (gi === 1 || g.id === "measure") { const gap = document.createElement("div"); gap.className = "gap"; bar.append(gap); }
    const b = document.createElement("button"); b.type = "button"; b.className = "grp"; b.dataset.group = g.id;
    b.setAttribute("aria-haspopup", g.tools.length > 1 || g.actions ? "menu" : "false"); b.setAttribute("aria-expanded", "false");
    if (g.tools.length) lastInGroup[g.id] = g.tools[0];
    const multi = g.tools.length > 1 || !!g.actions;
    const paint = () => {
      const t = lastInGroup[g.id];
      if (t) { const [, name, key] = toolInfo(t); b.innerHTML = `${svg(t)}<span class="k">${key}</span>${multi ? '<span class="more"></span>' : ""}`; b.title = `${g.name}: ${name} (${key})${multi ? " · basılı tut ya da sağ tıkla: diğer araçlar" : ""}`; b.setAttribute("aria-label", `${g.name}: ${name}`); }
      else { b.innerHTML = `${svg(g.id)}<span class="more"></span>`; b.title = g.name; b.setAttribute("aria-label", g.name); }
    };
    paint(); b.dataset.paint = "1"; (b as unknown as { _paint: () => void })._paint = paint;
    const openGroup = (viaPointer: boolean) => { if (!multi) return; openMenu(b, groupItems(g), { side: "right", title: g.name, role: viaPointer ? "pointer" : undefined }); };
    let timer = 0, held = false;
    b.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !multi) return; held = false; clearTimeout(timer);
      timer = window.setTimeout(() => { held = true; openGroup(true); }, 380);
    });
    const cancel = () => clearTimeout(timer);
    b.addEventListener("pointerup", () => { cancel(); setTimeout(() => { held = false; }, 0); });   // tıklama olayı pointerup'tan hemen sonra gelir
    b.addEventListener("pointerleave", cancel); b.addEventListener("pointercancel", cancel);
    b.addEventListener("contextmenu", (e) => { e.preventDefault(); cancel(); openGroup(true); });
    b.addEventListener("keydown", (e) => { if (multi && (e.key === "ArrowRight" || (e.key === "F10" && e.shiftKey))) { e.preventDefault(); openGroup(false); } });
    b.addEventListener("click", () => {
      if (held) { held = false; return; }       // basılı tutup menü açıldıysa tıklama sayılmaz
      closeMenu(); setTool(lastInGroup[g.id]);
    });
    bar.append(b);
  });
}

function syncGroups() {
  document.querySelectorAll<HTMLButtonElement>("#toolbar button.grp").forEach((b) => {
    const g = TOOL_GROUPS.find((x) => x.id === b.dataset.group)!;
    const inGroup = g.tools.includes(S.tool);
    if (inGroup) { lastInGroup[g.id] = S.tool; (b as unknown as { _paint: () => void })._paint(); }
    b.setAttribute("aria-pressed", String(inGroup));
  });
}

export function setTool(t: ToolId) {
  if (isAreaTool() && t !== S.tool) finishArea();
  cancelAngle();
  S.linkStart = null; S.tool = t;
  if (t === "calib") showTab("props");
  document.querySelectorAll<HTMLElement>("#tools button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tool === t ? "true" : "false"));
  syncGroups();
  S.cv.style.cursor = t === "select" ? "default" : "crosshair";
  $("hint").textContent = hintText(t);
  $("leftToggle").innerHTML = `<svg class="cur" viewBox="0 0 24 24" aria-hidden="true">${ICONS[t]}</svg>`;
  $("leftToggle").setAttribute("aria-label", "Araçlar: " + toolInfo(t)[1]);
  renderAll();
}
