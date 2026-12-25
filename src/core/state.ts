// Uygulamanın tek paylaşılan durumu. Modüller bu nesneyi okuyup yazar; DOM'a doğrudan bağlı değildir (tuval init'te verilir).
import type { Drag, Engine, Obj, Pt, Stop, Teams, ToolId } from "./types";
import type { CalPt, Calib } from "./calib";

export const S = {
  cv: null as unknown as HTMLCanvasElement,
  ctx: null as unknown as CanvasRenderingContext2D,
  img: null as CanvasImageSource | null,
  imgData: null as string | null,
  isSample: true,
  objects: [] as Obj[],
  /** Aralık çizimleri (video boyunca, durak dışında): durak dışındayken S.objects bu dizidir. */
  rangeObjs: [] as Obj[],
  /** Yeni çizimin türü: durak (dondur ve anlat) ya da aralık (oynarken ekranda kalır). */
  drawKind: "stop" as "stop" | "range",
  teams: { A: "#FFD400", B: "#E53935" } as Teams,
  tool: "select" as ToolId,
  selIds: new Set<number>(),
  selV: -1,
  undoStack: [] as string[],
  redoStack: [] as string[],
  seq: 1,
  drag: null as Drag | null,
  draftArea: null as number | null,
  linkStart: null as number | Pt | null,
  mouse: null as Pt | null,
  lastLayerClick: null as number | null,
  keyOn: true,
  sens: 50,
  maskShow: false,
  maskCanvas: null as HTMLCanvasElement | null,
  maskPreview: null as HTMLCanvasElement | null,
  /** Saha kalibrasyonu (Faz 2): zaman anahtarlı homografiler; yoksa null. */
  calib: null as Calib | null,
  /** Kalibrasyon aracının üzerinde çalıştığı kare/noktalar ve seçili şablon noktası. */
  calibDraft: null as { t: number; pts: CalPt[]; sel: string | null } | null,
  /** Saha boyutu seçimi (m), kalibrasyon henüz yokken de ayarlanabilir. */
  calibSize: [105, 68] as [number, number],
  calibLines: true,
  /** Açı aracı: çizilmekte olan açının kimliği ve hangi noktanın sıradaki olduğu. */
  angleDraft: null as { id: number; step: number } | null,
  // arayüz modu ve oynatma
  mode: "draw" as "code" | "draw" | "present",
  speed: 1,
  loop: false,
  // video modu
  videoMode: false,
  videoName: "",
  videoFile: null as { arrayBuffer(): Promise<ArrayBuffer> } | null,
  /** Video dosyası değil de URL'den (masaüstü) açıldıysa adres; ses okumak için Range istekleri kullanılır. */
  videoUrl: null as string | null,
  stops: [] as Stop[],
  activeStop: null as Stop | null,
  engine: null as Engine | null,
  stopSeq: 1,
  // proje dosyası
  projHandle: null as unknown,
  projFile: "",
  dirty: false,
  pendingVideoProject: null as unknown,
};

/** Nesne listesini değiştirir. Aktif durak varsa onunla aynı diziyi paylaşır (eski sürümde durak listesi bayat kalabiliyordu). */
export function setObjects(list: Obj[]) {
  S.objects = list;
  if (S.activeStop) S.activeStop.objects = list;
  else if (S.videoMode) S.rangeObjs = list;
}
