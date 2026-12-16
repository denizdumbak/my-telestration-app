export type Pt = [number, number];
export type ObjType = "ring" | "area" | "arrow" | "link" | "label" | "text" | "shape" | "pen" | "spot" | "dist" | "angle" | "lens" | "grid";
export type ToolId = "select" | "ring" | "area" | "arrow" | "link" | "label" | "text" | "shape" | "pen" | "vision" | "spot" | "dist" | "angle" | "marea" | "lens" | "calib";

/** Çizim nesnesi. Türe göre değişen alanlar (x/y, pts, p1/p2, a/b/c ...) için gevşek tip; sahneyi JSON olarak saklıyoruz. */
export interface Obj {
  id: number;
  type: ObjType;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [k: string]: any;
}
export interface Teams { A: string; B: string }

/** Videodaki durak: o karede görüntü donar, çizimler animasyonla gelir. */
export interface Stop {
  id: number;
  t: number;
  hold: number;
  anim: boolean;
  objects: Obj[];
  frame: HTMLCanvasElement;
  mask: HTMLCanvasElement | null;
  maskPv: HTMLCanvasElement | null;
}

/** Süren sürükleme işlemi: kind işlemin türünü (taşı, köşe, tutamaç, kutu seçimi ...), diğer alanlar türe göre kullanılır. */
export interface Drag {
  kind: string;
  start?: Pt; cur?: Pt; additive?: boolean;
  last?: Pt; moved?: boolean;
  create?: boolean; focus?: boolean; i?: number; tracked?: boolean;
}

export interface Handle { k: string; p: Pt; i?: number; mid?: boolean; plus?: boolean; cross?: boolean }

export interface Rec { onProgress(): void; finish(): void; cancel(): void }
export interface Engine {
  list?: Stop[];
  done?: Set<number>;
  frozen?: { stop: Stop; start: number } | null;
  rec: Rec | null;
  raf: number;
  preview?: boolean;
  release?: boolean;
}
