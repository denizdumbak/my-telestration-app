// 2D saha şablonu: FIFA standart ölçüleri (metre), kalibrasyon için bilinen noktalar ve çizgiler.
// Koordinat: X saha uzunluğu boyunca (0 = sol gol çizgisi), Y saha genişliği boyunca (0 = üst çizgi, şablon haritasında yukarıdaki).
import type { Pt } from "./homography";

export const FIFA_L = 105, FIFA_W = 68;
export const BOX_D = 16.5, BOX_W = 40.32, SIX_D = 5.5, SIX_W = 18.32, SPOT_D = 11, CC_R = 9.15, GOAL_W = 7.32;
export const SIZE_LIMITS = { minL: 40, maxL: 130, minW: 30, maxW: 100 };

export interface TemplatePoint { id: string; name: string; group: string; pit: Pt }

const sq = (v: number) => v * v;
/** Şablon noktaları: köşeler, ceza sahası, kale alanı, penaltı noktası/yayı, direkler, orta çizgi ve orta daire. */
export function templatePoints(L: number, W: number): TemplatePoint[] {
  const out: TemplatePoint[] = [], push = (id: string, name: string, group: string, X: number, Y: number) => out.push({ id, name, group, pit: [X, Y] });
  const cy = W / 2, by = (W - BOX_W) / 2, sy = (W - SIX_W) / 2, arcDy = Math.sqrt(sq(CC_R) - sq(BOX_D - SPOT_D));
  push("k:ul", "Köşe: sol üst", "Köşeler", 0, 0); push("k:ll", "Köşe: sol alt", "Köşeler", 0, W);
  push("k:ur", "Köşe: sağ üst", "Köşeler", L, 0); push("k:lr", "Köşe: sağ alt", "Köşeler", L, W);
  (["l", "r"] as const).forEach((e) => {
    const X = (d: number) => (e === "l" ? d : L - d), side = e === "l" ? "Sol" : "Sağ";
    push(`${e}:pg-u`, `${side} ceza sahası, gol çizgisi köşesi (üst)`, `${side} ceza sahası`, X(0), by);
    push(`${e}:pg-d`, `${side} ceza sahası, gol çizgisi köşesi (alt)`, `${side} ceza sahası`, X(0), W - by);
    push(`${e}:pf-u`, `${side} ceza sahası, ön köşe (üst)`, `${side} ceza sahası`, X(BOX_D), by);
    push(`${e}:pf-d`, `${side} ceza sahası, ön köşe (alt)`, `${side} ceza sahası`, X(BOX_D), W - by);
    push(`${e}:sg-u`, `${side} kale alanı, gol çizgisi köşesi (üst)`, `${side} kale alanı`, X(0), sy);
    push(`${e}:sg-d`, `${side} kale alanı, gol çizgisi köşesi (alt)`, `${side} kale alanı`, X(0), W - sy);
    push(`${e}:sf-u`, `${side} kale alanı, ön köşe (üst)`, `${side} kale alanı`, X(SIX_D), sy);
    push(`${e}:sf-d`, `${side} kale alanı, ön köşe (alt)`, `${side} kale alanı`, X(SIX_D), W - sy);
    push(`${e}:spot`, `${side} penaltı noktası`, `${side} ceza sahası`, X(SPOT_D), cy);
    push(`${e}:arc-u`, `${side} ceza yayı, ceza sahası çizgisi kesişimi (üst)`, `${side} ceza sahası`, X(BOX_D), cy - arcDy);
    push(`${e}:arc-d`, `${side} ceza yayı, ceza sahası çizgisi kesişimi (alt)`, `${side} ceza sahası`, X(BOX_D), cy + arcDy);
    push(`${e}:post-u`, `${side} kale direği (üst)`, `${side} kale alanı`, X(0), cy - GOAL_W / 2);
    push(`${e}:post-d`, `${side} kale direği (alt)`, `${side} kale alanı`, X(0), cy + GOAL_W / 2);
  });
  push("m:u", "Orta çizgi, üst çizgiyle kesişim", "Orta saha", L / 2, 0); push("m:d", "Orta çizgi, alt çizgiyle kesişim", "Orta saha", L / 2, W);
  push("m:c", "Orta nokta", "Orta saha", L / 2, cy);
  push("m:cu", "Orta daire, orta çizgi kesişimi (üst)", "Orta saha", L / 2, cy - CC_R); push("m:cd", "Orta daire, orta çizgi kesişimi (alt)", "Orta saha", L / 2, cy + CC_R);
  push("m:cl", "Orta daire, sol uç", "Orta saha", L / 2 - CC_R, cy); push("m:cr", "Orta daire, sağ uç", "Orta saha", L / 2 + CC_R, cy);
  return out;
}
export const templateById = (L: number, W: number, id: string) => templatePoints(L, W).find((p) => p.id === id);

const arc = (cx: number, cy: number, r: number, a0: number, a1: number, n = 40): Pt[] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as Pt; });

/** Sahanın çizgileri (kalibrasyon önizlemesi ve küçük harita): her biri bir kırık çizgi. */
export function pitchLines(L: number, W: number): Pt[][] {
  const cy = W / 2, by = (W - BOX_W) / 2, sy = (W - SIX_W) / 2, lines: Pt[][] = [];
  lines.push([[0, 0], [L, 0], [L, W], [0, W], [0, 0]], [[L / 2, 0], [L / 2, W]], arc(L / 2, cy, CC_R, 0, Math.PI * 2, 64));
  (["l", "r"] as const).forEach((e) => {
    const X = (d: number) => (e === "l" ? d : L - d);
    lines.push([[X(0), by], [X(BOX_D), by], [X(BOX_D), W - by], [X(0), W - by]], [[X(0), sy], [X(SIX_D), sy], [X(SIX_D), W - sy], [X(0), W - sy]]);
    const a = Math.acos((BOX_D - SPOT_D) / CC_R);
    lines.push(e === "l" ? arc(SPOT_D, cy, CC_R, -a, a, 24) : arc(L - SPOT_D, cy, CC_R, Math.PI - a, Math.PI + a, 24));
    lines.push([[X(SPOT_D) - 0.4, cy], [X(SPOT_D) + 0.4, cy]], [[X(SPOT_D), cy - 0.4], [X(SPOT_D), cy + 0.4]]);
    lines.push([[X(0), cy - GOAL_W / 2], [X(-1.5), cy - GOAL_W / 2], [X(-1.5), cy + GOAL_W / 2], [X(0), cy + GOAL_W / 2]]);
  });
  return lines;
}

/** Izgara: 18 bölge (6 sütun × 3 sıra), 5 koridor (kanat, yarı alan, merkez, yarı alan, kanat) ve üçte bir bölümleri. */
export function channelEdges(W: number): number[] {
  const k = W / FIFA_W, by = (FIFA_W - BOX_W) / 2, sy = (FIFA_W - SIX_W) / 2;
  return [0, by * k, sy * k, (FIFA_W - sy) * k, (FIFA_W - by) * k, W];
}
export const CHANNEL_NAMES = ["Kanat", "Yarı alan", "Merkez", "Yarı alan", "Kanat"];
export const zoneEdgesX = (L: number) => Array.from({ length: 7 }, (_, i) => (L * i) / 6);
export const zoneEdgesY = (W: number) => Array.from({ length: 4 }, (_, i) => (W * i) / 3);
export const thirdEdgesX = (L: number) => [0, L / 3, (2 * L) / 3, L];

/** Çokgenin alanı (ayakkabı bağı formülü). */
export function polyArea(pts: Pt[]): number { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; }
