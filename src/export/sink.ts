// Dışa aktarılan MP4'ün yazıldığı yer. Uzun çıktılar belleğe birikmesin diye mümkünse doğrudan diske akıtılır:
// Chrome/Edge (File System Access), masaüstü uygulaması (konumlu dosya yazma). Olmazsa bellekte tutulur ve indirme olarak sunulur.
import { ArrayBufferTarget, FileSystemWritableFileStreamTarget, StreamTarget } from "mp4-muxer";
import { platform } from "../platform";
import { getBridge } from "../platform/electron";

export interface Sink {
  target: ArrayBufferTarget | FileSystemWritableFileStreamTarget | StreamTarget;
  /** true: veri diske akıtılır (bellekte birikmez). */
  streaming: boolean;
  /** Muxer.finalize() sonrası: dosyayı kapatır / sunar. Kaydedilen yer ya da ad. */
  close(): Promise<string>;
  /** İptal ya da hata: yarım dosyayı bırakır. */
  abort(): Promise<void>;
}
type WinFS = { showSaveFilePicker?: (o: unknown) => Promise<{ name: string; createWritable(): Promise<FileSystemWritableFileStream> }> };
const CH = 16 * 1024 * 1024;

/** Çıktı yerini açar; kullanıcı kaydetme penceresini iptal ederse null. Dokunma/tık işleyicisinden, başka await olmadan çağır (tarayıcı kullanıcı etkinliği ister). */
export async function openSink(filename: string): Promise<Sink | null> {
  const bridge = getBridge();
  if (bridge) {
    const t = await bridge.exportFile.begin(filename); if (!t) return null;
    let q: Promise<void> = Promise.resolve(), err: Error | null = null;
    const target = new StreamTarget({ chunked: true, chunkSize: CH, onData: (data, position) => { const copy = data.slice(); q = q.then(() => bridge.exportFile.chunk(t.id, copy, position)).catch((e) => { err = e as Error; }); } });
    return { target, streaming: true,
      async close() { await q; if (err) { await bridge.exportFile.abort(t.id).catch(() => {}); throw err; } const r = await bridge.exportFile.end(t.id); return r.path; },
      async abort() { await q.catch(() => {}); await bridge.exportFile.abort(t.id).catch(() => {}); } };
  }
  const w = window as unknown as WinFS;
  if (platform.kind === "web" && typeof w.showSaveFilePicker === "function") {
    let h; try { h = await w.showSaveFilePicker({ suggestedName: filename, types: [{ description: "MP4 video", accept: { "video/mp4": [".mp4"] } }] }); }
    catch (e) { if (e && (e as Error).name === "AbortError") return null; throw e; }
    const stream = await h.createWritable();
    return { target: new FileSystemWritableFileStreamTarget(stream, { chunkSize: CH }), streaming: true,
      async close() { await stream.close(); return h.name; }, async abort() { try { await stream.abort(); } catch (_) { /* yok say */ } } };
  }
  const target = new ArrayBufferTarget();
  return { target, streaming: false,
    async close() { await platform.deliverFile(filename, new Blob([target.buffer], { type: "video/mp4" }), null); return filename; }, async abort() { /* bellekteki veri atılır */ } };
}
