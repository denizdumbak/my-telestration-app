export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

type Attrs = Record<string, string | number | ((e: Event) => void)>;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, kids: (Node | null | undefined | false)[] = []): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (k === "text") e.textContent = String(v);
    else if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, String(v));
  });
  kids.forEach((c) => c && e.append(c));
  return e;
}
export function field(label: string, control: Node, out?: Node | null) {
  return el("div", { class: "field" }, [el("span", {}, [document.createTextNode(label), out || null]), control]);
}
