// Açılır menü (araç grubu seçenekleri, Dosya ve Dışa aktar menüleri). Aynı anda tek menü açık olur.
export interface MenuItem {
  label?: string; key?: string; icon?: string; hint?: string;
  act?: () => void; disabled?: boolean; checked?: boolean; sep?: boolean;
}
let current: { el: HTMLElement; anchor: HTMLElement; off: () => void } | null = null;

export const menuOpen = () => !!current;
export function closeMenu() {
  if (!current) return;
  const { el, anchor, off } = current; current = null; off(); el.remove();
  anchor.setAttribute("aria-expanded", "false");
}

/** anchor'a göre menü açar. side: "bottom" düğmenin altına, "right" sağına. */
export function openMenu(anchor: HTMLElement, items: MenuItem[], opts: { side?: "bottom" | "right"; title?: string; role?: string } = {}) {
  closeMenu();
  const box = document.createElement("div"); box.className = "flyout"; box.setAttribute("role", "menu");
  if (opts.title) { const t = document.createElement("div"); t.className = "fl-title"; t.textContent = opts.title; box.append(t); }
  items.forEach((it) => {
    if (it.sep) { const h = document.createElement("div"); h.className = "hr"; box.append(h); return; }
    const b = document.createElement("button"); b.type = "button"; b.setAttribute("role", "menuitem");
    if (it.checked != null) { b.setAttribute("role", "menuitemradio"); b.setAttribute("aria-checked", String(it.checked)); }
    b.disabled = !!it.disabled;
    b.innerHTML = `${it.icon ? `<svg viewBox="0 0 24 24" aria-hidden="true">${it.icon}</svg>` : ""}<span class="nm"></span>${it.key ? `<kbd>${it.key}</kbd>` : ""}${it.hint ? `<kbd>${it.hint}</kbd>` : ""}`;
    (b.querySelector(".nm") as HTMLElement).textContent = it.label || "";
    b.addEventListener("click", () => { closeMenu(); it.act?.(); });
    box.append(b);
  });
  document.body.append(box);
  const r = anchor.getBoundingClientRect(), mw = box.offsetWidth, mh = box.offsetHeight, W = window.innerWidth, H = window.innerHeight;
  let x: number, y: number;
  if ((opts.side || "bottom") === "right") { x = r.right + 6; y = r.top; }
  else { x = r.left; y = r.bottom + 6; if (x + mw > W - 8) x = r.right - mw; }
  box.style.left = Math.max(6, Math.min(W - mw - 6, x)) + "px"; box.style.top = Math.max(6, Math.min(H - mh - 6, y)) + "px";
  anchor.setAttribute("aria-expanded", "true");
  const onDown = (e: PointerEvent) => { if (!box.contains(e.target as Node) && !anchor.contains(e.target as Node)) closeMenu(); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeMenu(); anchor.focus(); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); const bs = [...box.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")]; if (!bs.length) return;
      const i = bs.indexOf(document.activeElement as HTMLButtonElement); bs[(i + (e.key === "ArrowDown" ? 1 : -1) + bs.length) % bs.length].focus();
    }
  };
  const onBlur = () => closeMenu();
  document.addEventListener("pointerdown", onDown, true); document.addEventListener("keydown", onKey, true);
  window.addEventListener("blur", onBlur); window.addEventListener("resize", onBlur);
  current = { el: box, anchor, off: () => { document.removeEventListener("pointerdown", onDown, true); document.removeEventListener("keydown", onKey, true); window.removeEventListener("blur", onBlur); window.removeEventListener("resize", onBlur); } };
  const first = box.querySelector<HTMLButtonElement>("button:not(:disabled)"); if (first && opts.role !== "pointer") first.focus({ preventScroll: true });
}
