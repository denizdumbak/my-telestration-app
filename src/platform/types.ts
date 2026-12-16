/**
 * Platform adaptörü: dosya açma/kaydetme, indirme/dışa aktarma, tercih saklama ve uygulama yaşam döngüsü
 * gibi tarayıcıya (ya da masaüstü kabuğuna) özgü her şey bu arayüzün arkasındadır.
 * Renderer kodu (çizim, araçlar, video, arayüz) doğrudan File System Access, indirme bağlantısı,
 * service worker ya da localStorage kullanmaz; yalnızca `platform` nesnesini kullanır.
 *
 * Uygulamalar: platform/web.ts (tarayıcı / PWA / artifact görüntüleyici).
 * Sıradaki: platform/electron.ts (preload köprüsüyle fs, dialog, shell); `createPlatform` seçimi platform/index.ts'te.
 */
export type PlatformKind = "web" | "viewer" | "electron";

export interface ProjectSaveRequest {
  data: string;
  suggestedName: string;
  /** "Farklı kaydet" */
  asNew: boolean;
  /** Önceki kayıttan dönen tutamaç; aynı dosyanın üzerine yazmak için. */
  handle: unknown;
}
export interface ProjectSaveResult { name: string; handle: unknown }
export interface OpenedProject { file: File; handle: unknown }

/** Dışarıdan gelen öğe: masaüstünde dosya diyaloğu, sürükle-bırak, çift tıklama ya da "Son açılanlar". */
export type ExternalItem =
  | { kind: "video"; name: string; url: string }
  | { kind: "image"; file: File }
  | { kind: "project"; file: File; handle: unknown };

export interface Platform {
  readonly kind: PlatformKind;
  /** Aynı dosyanın üzerine kaydedebilir mi (File System Access / Electron fs). Hayır ise her kayıt indirme olarak sunulur. */
  readonly canSaveInPlace: boolean;
  /** Proje dosyasını kaydeder. İptal edilirse null döner; başarısızlıkta hata fırlatır. */
  saveProject(req: ProjectSaveRequest): Promise<ProjectSaveResult | null>;
  /** Proje seçme penceresini açar. İptal edilirse null. */
  openProject(): Promise<OpenedProject | null>;
  /** Çıktıyı (PNG, MP4, proje JSON'u) kullanıcıya sunar: indirme / kaydetme penceresi. previewBlob: indirme yoksa gösterilecek görsel. */
  deliverFile(filename: string, data: Blob | string, previewBlob?: Blob | null): Promise<void>;
  /** Uygulama dışarıdan bir proje dosyasıyla açıldığında (çift tıklama) çağrılır. */
  onLaunchFile(cb: (file: File, handle: unknown) => void): void;
  /** Kaydedilmemiş değişiklik varken pencere kapanmasını engelleyen koruma. */
  setUnsavedGuard(hasUnsaved: () => boolean): void;
  /** (Masaüstü) Yerel menü komutu geldiğinde çağrılır. */
  onMenuCommand?(cb: (cmd: string) => void): void;
  /** (Masaüstü) Görüntü/video/proje seçme penceresi. Video diskten akıtılır, belleğe kopyalanmaz. */
  openMedia?(): Promise<ExternalItem | null>;
  /** (Masaüstü) Pencereye bırakılan dosyayı öğeye çevirir; tanınmazsa null. */
  itemFromDrop?(f: File): Promise<ExternalItem | null>;
  /** (Masaüstü) Uygulama dışından (çift tıklama, son açılanlar, ikinci örnek) gelen öğeler. */
  onOpenItem?(cb: (item: ExternalItem) => void): void;
  /** Sunum: tam ekran. Masaüstünde ikinci ekran varsa pencere oraya taşınır. */
  present?: { enter(): Promise<{ second: boolean }>; exit(): Promise<void> };
  /** Çevrimdışı çalışma (service worker vb.). */
  enableOffline(): void;
  /** Küçük tercih deposu (menü konumları vb.). */
  prefs: { get(key: string): string | null; set(key: string, value: string): void };
}

/** Platformun arayüze geri bildirim vermesi için kancalar. */
export interface PlatformUi {
  toast(message: string): void;
  /** İndirme yapılamayan görünümlerde görseli gösterir (sağ tıkla kaydet). */
  showImagePreview(blob: Blob): void;
}
