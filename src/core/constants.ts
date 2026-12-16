import type { ToolId } from "./types";

export const FONTS = ["Barlow Condensed", "Barlow", "Oswald", "Roboto Condensed", "Bebas Neue"];
export const SWATCHES: [string, string][] = [["#FFFFFF", "Beyaz"], ["@A", "Takım A"], ["@B", "Takım B"], ["#FFD400", "Sarı"], ["#E53935", "Kırmızı"], ["#2EC4C6", "Camgöbeği"], ["#1E3A8A", "Lacivert"], ["#141414", "Siyah"]];
export const ICONS: Record<string, string> = {
  select: '<path d="M5 3l14 8-6 2-3 6z"/>',
  ring: '<ellipse cx="12" cy="15" rx="9" ry="4"/><path d="M12 4v7"/>',
  area: '<path d="M4 17l4-11 9 2 3 9z"/><circle cx="4" cy="17" r="1.3"/><circle cx="8" cy="6" r="1.3"/><circle cx="17" cy="8" r="1.3"/><circle cx="20" cy="17" r="1.3"/>',
  arrow: '<path d="M4 18c3-9 10-12 15-10"/><path d="M15 5l4 3-3 4"/>',
  link: '<circle cx="5" cy="17" r="2.2"/><circle cx="19" cy="7" r="2.2"/><path d="M7 15.5l10-7"/>',
  label: '<path d="M4 20l4-5h12"/><path d="M9 11h9M9 7h6"/>',
  text: '<path d="M5 5h14M12 5v14M9 19h6"/>',
  shape: '<rect x="4" y="5" width="9" height="9" rx="1"/><circle cx="16" cy="15" r="5"/>',
  pen: '<path d="M4 20c2-5 4-2 6-6s3-7 5-7 3 3 5 2"/>',
  vision: '<circle cx="5" cy="17" r="1.8"/><path d="M6.8 15.6L18 7M6.9 18L20 15.5"/><path d="M18 7c2 2 2.6 5.5 2 8.5"/><path d="M11 13.5c1 1 1.2 2.2 1 3.3M14.5 11.5c1.3 1.4 1.6 3.4 1.2 5.2" opacity=".5"/>',
  spot: '<ellipse cx="12" cy="19" rx="6.5" ry="2.3"/><path d="M5.5 19V4M18.5 19V4"/><path d="M8.5 8v6M12 6v8" opacity=".45"/>',
  dist: '<path d="M4 18L20 6"/><path d="M4 14v8M20 2v8" transform="translate(0 0)"/><path d="M9 13.5l1.4 1.6M12.5 10.8l1.4 1.6" opacity=".6"/>',
  angle: '<path d="M4 20L20 20M4 20L17 7"/><path d="M11 20a7 7 0 0 0-2-5"/>',
  marea: '<path d="M4 17l4-11 9 2 3 9z"/><path d="M9 12h6M12 9v6" opacity=".6"/>',
  lens: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/><path d="M8 10.5h5M10.5 8v5" opacity=".6"/>',
  calib: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M12 5v14M3 12h4V8h0M21 12h-4"/><circle cx="12" cy="12" r="2.6"/><circle cx="3" cy="5" r="1.3"/><circle cx="21" cy="19" r="1.3"/>',
  grid: '<rect x="3" y="5" width="18" height="14"/><path d="M9 5v14M15 5v14M3 10h18M3 14.5h18" opacity=".7"/>',
};
export const TOOLS: [ToolId, string, string][] = [
  ["select", "Seç / taşı", "V"], ["ring", "Oyuncu halkası", "H"], ["area", "Alan", "A"], ["arrow", "Ok / çizgi", "O"],
  ["link", "Bağlantı çizgisi", "B"], ["label", "İsim etiketi", "E"], ["text", "Yazı", "T"], ["shape", "Şekil", "S"], ["vision", "Görüş", "G"], ["spot", "Spotlight", "L"], ["pen", "Kalem", "K"],
  ["dist", "Mesafe ölçümü", "D"], ["angle", "Açı ölçümü", "W"], ["marea", "Alan ölçümü (m²)", "Y"], ["lens", "Büyüteç", "Z"], ["calib", "Saha kalibrasyonu", "C"],
];
/** Sol araç çubuğu grupları (yeni arayüz). Her grubun simgesi son kullanılan aracını gösterir; basılı tutunca / sağ tıklayınca tüm araçlar açılır. */
export interface ToolGroup { id: string; name: string; tools: ToolId[]; actions?: { id: string; label: string; key: string; icon: string }[] }
export const TOOL_GROUPS: ToolGroup[] = [
  { id: "select", name: "Seç", tools: ["select"] },
  { id: "player", name: "Oyuncu", tools: ["ring", "spot", "label"] },
  { id: "line", name: "Çizgi", tools: ["arrow", "link", "pen", "text"] },
  { id: "area", name: "Alan", tools: ["area", "shape", "vision"] },
  { id: "measure", name: "Ölçüm", tools: ["dist", "angle", "marea", "lens", "calib"], actions: [{ id: "grid", label: "Saha ızgarası", key: "Q", icon: "grid" }] },
];
ICONS.measure = '<path d="M3 16l13-13 5 5L8 21z"/><path d="M7 12l2 2M10 9l2 2M13 6l2 2"/>';
export const HINTS: Record<string, string> = {
  select: "Tıkla: seç · Ctrl/Shift+tıkla: çoklu seç · Boşlukta sürükle: kutu seçimi · Del: sil · Ctrl+D: çoğalt",
  ring: "Oyuncunun ayağına tıkla. Sürükleyerek yerleştir",
  area: "Köşe eklemek için tıkla · İlk köşeye tıkla ya da Enter: bitir · Çift tıkla köşeyi siler",
  arrow: "Başlangıçtan bitişe sürükle · Seç aracıyla ortadaki tutamaçtan kavisi ayarla",
  link: "Halkalara sırayla tıkla, zincir kurulur · Esc: zinciri bitir",
  label: "Halkaya tıkla: ona bağlı etiket · Boşa tıkla: serbest etiket · Metni panelde yaz",
  text: "Yazının yerine tıkla, metni panelde yaz",
  shape: "Sürükleyerek dikdörtgen veya elips çiz · Görüş: oyuncunun ayağından baktığı yere sürükle",
  pen: "Serbest çizim için sürükle",
  vision: "Oyuncunun ayağından baktığı yere sürükle · Koni ya da silindir, tarama dalgalarıyla",
  spot: "Oyuncunun ayağına tıkla: ışık sütunu yukarıdan iner · Üstteki tutamaçla yüksekliği, yandakiyle genişliği ayarla",
  dist: "Başlangıçtan bitişe sürükle: iki nokta arası metre (kalibrasyon yoksa piksel ve uyarı) · Noktalar yerde olmalı",
  angle: "Üç noktaya sırayla tıkla: ilk kol, köşe, ikinci kol · Esc: iptal",
  marea: "Köşelere tıkla, ilk köşeye ya da Enter ile bitir: çokgenin m² değeri çokgenin ortasında görünür",
  lens: "Büyütmek istediğin yere tıkla: daire içinde 2–4 kat zoom · Sürükle: taşı · Tutamaçla boyutu ayarla",
  calib: "Sağ panelden saha şablonundan bir nokta seç, sonra görüntüde aynı noktaya tıkla · En az 4 nokta · Noktaları sürükleyerek düzelt",
};
export const TYPE_NAMES: Record<string, string> = { ring: "Halka", area: "Alan", arrow: "Ok", link: "Bağlantı", label: "Etiket", text: "Yazı", shape: "Şekil", pen: "Kalem", spot: "Spotlight", vision: "Görüş", dist: "Mesafe", angle: "Açı", marea: "Alan ölçümü", lens: "Büyüteç", calib: "Saha kalibrasyonu", grid: "Saha ızgarası" };
export const GROUND_DEFAULT: Record<string, boolean> = { ring: true, area: true, link: true, shape: true, arrow: false, label: false, text: false, pen: false, spot: false, dist: false, angle: false, lens: false, grid: false };
export const RING_OP: Record<string, number> = { beyaz: 0.3, dolgulu: 0.45, koyu: 0.55, ikiton: 0.16 };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const defaults: Record<string, Record<string, any>> = {
  ring: { style: "dolgulu", color: "@A", size: 26, op: 0.45, sw: 3 },
  area: { color: "#0F3D4A", pattern: "duz", op: 0.55, edge: true, ew: 3, edgeColor: "#FFFFFF" },
  arrow: { color: "#FFFFFF", w: 3, dashed: true, head: true, curved: true },
  link: { color: "#FFFFFF", w: 2.5, dashed: false },
  label: { style: "underline", text: "Oyuncu", color: "#FFFFFF", boxColor: "#1A1A1A", size: 17, font: "Barlow Condensed" },
  text: { text: "Yazı", font: "Barlow Condensed", size: 34, color: "#FFFFFF", bold: true, bg: false, bgColor: "#141414" },
  shape: { kind: "rect", color: "#2EC4C6", op: 0.3, stroke: true, sw: 2.5, strokeColor: "#FFFFFF", form: "silindir", bw: 34 },
  pen: { color: "#FFFFFF", w: 3 },
  spot: { color: "#FFFFFF", size: 26, h: 230, op: 0.35 },
  dist: { color: "#FFD400", w: 3, dashed: false, size: 17 },
  angle: { color: "#FFD400", w: 3, size: 17 },
  lens: { color: "#FFFFFF", size: 60, zoom: 2.5, badge: true },
  grid: { color: "#FFFFFF", op: 0.25, z18: true, ch5: false, th3: false, labels: true, fs: 15 },
  vision: { kind: "vision", form: "koni", bw: 70, color: "#FFD400", op: 0.3, stroke: true, sw: 2, strokeColor: "#FFFFFF", scan: true },
};
Object.keys(defaults).forEach((k) => (defaults[k].ground = GROUND_DEFAULT[k]));
defaults.vision.ground = true;

export const FPS = 30, MAX_W = 1920, TOL = 0.5 / FPS;
export const MDUR = 1.0; // tek öğenin giriş süresi (sn)
export const SAMPLE_PLAYERS: [number, number][] = [[900, 330], [1120, 290], [1300, 420], [1180, 610], [880, 560], [700, 700], [1420, 700], [620, 300]];
