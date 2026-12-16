import { S } from "../core/state";
import { HINTS, ICONS, TOOLS } from "../core/constants";
import { $ } from "../ui/dom";
import { finishArea } from "../core/model";
import { renderAll } from "../render/overlay";
import type { ToolId } from "../core/types";

export function hintText(t: string) {
  if (S.videoMode && !S.activeStop) return "Çizmek istediğin karede dur, bir araç seçip çiz: o kare durak olur · Boşluk: önizle · ←/→: kare kare";
  return HINTS[t];
}
export function buildTools() {
  const nav = $("tools");
  TOOLS.forEach(([id, name, key]) => {
    const b = document.createElement("button"); b.type = "button"; b.dataset.tool = id;
    b.title = `${name} (${key})`; b.setAttribute("aria-label", name);
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[id]}</svg><span class="k">${key}</span>`;
    b.addEventListener("click", () => setTool(id));
    nav.append(b);
  });
}
export function setTool(t: ToolId) {
  if (S.tool === "area" && t !== "area") finishArea();
  S.linkStart = null; S.tool = t;
  document.querySelectorAll<HTMLElement>("#tools button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tool === t ? "true" : "false"));
  S.cv.style.cursor = t === "select" ? "default" : "crosshair";
  $("hint").textContent = hintText(t);
  $("leftToggle").innerHTML = `<svg class="cur" viewBox="0 0 24 24" aria-hidden="true">${ICONS[t]}</svg>`;
  $("leftToggle").setAttribute("aria-label", "Araçlar: " + TOOLS.find((x) => x[0] === t)![1]);
  renderAll();
}
