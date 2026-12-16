import { MDUR } from "../core/constants";
import type { Obj } from "../core/types";
import { easeInOut } from "./easing";

/** Girişin sırası: önce zemin (alan, şekil), sonra spotlight ve halkalar, görüş, bağlantılar, oklar, en son yazılar. */
export const ORDER: Record<string, number> = { grid: -1, area: 0, shape: 1, spot: 2, ring: 3, link: 4, arrow: 5, pen: 6, dist: 6.2, angle: 6.4, label: 7, text: 8, lens: 9 };
const ord = (o: Obj) => (o.type === "shape" && o.kind === "vision" ? 3.5 : ORDER[o.type]);

/** Bir durağın t = el saniyesindeki öğe ilerlemeleri (p<=0: henüz yok, 0..1: giriş animasyonu, >=1: yerleşmiş) ve genel saydamlık. */
export function stopProgress(s: { objects: Obj[]; anim: boolean; hold: number }, el: number) {
  const list = s.objects.map((o, i) => [o, i] as const).sort((a, b) => (ord(a[0]) - ord(b[0])) || (a[1] - b[1])).map((x) => x[0]);
  const prog = new Map<number, number>(), n = list.length, gap = n > 1 ? Math.min(0.4, 2.4 / (n - 1)) : 0;
  list.forEach((o, i) => prog.set(o.id, s.anim ? (el - 0.3 - i * gap) / MDUR : 1 + Math.max(0, el) / MDUR));
  const out = 0.5, alpha = el > s.hold - out ? easeInOut(Math.max(0, (s.hold - el) / out)) : 1;
  return { prog, alpha };
}
