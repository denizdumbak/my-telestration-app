import { $ } from "./dom";
let tt: ReturnType<typeof setTimeout>;
export function toast(m: string) {
  const t = $("toast"); t.textContent = m; t.hidden = false;
  clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), 2600);
}
