import { S } from "../core/state";
import { $ } from "../ui/dom";
import { toast } from "../ui/toast";
import { hintText } from "../tools/toolbar";

export const KIND_HINT = { stop: "Durak: video o karede donar, çizimler animasyonla gelir (dondur ve anlat)", range: "Aralık: çizim video oynarken ekranda kalır; süresini zaman çizelgesinden ayarlarsın" };
/** Yeni çizimlerin türü: durak (dondur ve anlat) ya da aralık (oynarken ekranda kalır). */
export function setDrawKind(k: "stop" | "range", quiet = false) {
  S.drawKind = k;
  document.querySelectorAll<HTMLElement>("#drawKind button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === k)));
  if (!quiet) toast(KIND_HINT[k]);
  $("hint").textContent = hintText(S.tool);
}
export function initDrawKind() {
  document.querySelectorAll<HTMLElement>("#drawKind button").forEach((b) => b.addEventListener("click", () => setDrawKind(b.dataset.kind as "stop" | "range")));
  setDrawKind(S.drawKind, true);
}
