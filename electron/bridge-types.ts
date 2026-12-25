/** Preload ile renderer arasındaki dar API. Hem preload hem renderer bu tipleri paylaşır (yalnızca tip, çalışma zamanı kodu yok). */
export type OpenedPayload =
  | { kind: "project"; name: string; path: string; text: string }
  | { kind: "video"; name: string; url: string }
  | { kind: "image"; name: string; mime: string; bytes: Uint8Array };

export interface TacBridge {
  readonly isElectron: true;
  readonly version: string;
  /** Tercihler (userData/prefs.json): açılışta bir kez eşzamanlı okunur, yazma arka planda. */
  prefs: { all: Record<string, string>; set(key: string, value: string): void };
  project: {
    open(): Promise<OpenedPayload | null>;
    /** path verilirse (ve daha önce kullanıcı tarafından seçilmişse) aynı dosyanın üzerine yazar. */
    save(req: { text: string; suggestedName: string; path: string | null }): Promise<{ name: string; path: string } | null>;
  };
  media: {
    open(): Promise<OpenedPayload | null>;
    /** Sürükle-bırakılan dosyayı yerel yola çevirip ana sürece kaydettirir. */
    fromDrop(file: File): Promise<OpenedPayload | null>;
  };
  exportFile: {
    begin(filename: string): Promise<{ id: string; path: string } | null>;
    /** position verilirse veri dosyanın o konumuna yazılır (MP4 başlığı sonradan güncellenir); verilmezse sona eklenir. */
    chunk(id: string, data: Uint8Array, position?: number): Promise<void>;
    end(id: string): Promise<{ path: string }>;
    abort(id: string): Promise<void>;
  };
  /** Sunum: pencereyi tam ekran yapar; ikinci ekran varsa oraya taşır. exit eski konumu geri getirir. */
  present: { enter(): Promise<{ second: boolean; screens: number }>; exit(): Promise<void> };
  onMenu(cb: (cmd: string) => void): void;
  onOpen(cb: (item: OpenedPayload) => void): void;
  /** Ana süreç açılış öğelerini bu çağrıdan sonra iletir (renderer hazır). */
  ready(): void;
}
