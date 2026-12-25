// MP4/MOV H.264 video izi: örnek tablosunu (dosyayı belleğe almadan) okur ve istenen aralığı VideoDecoder ile çözer.
// Oynatma listesi dışa aktarımı klipleri gerçek zamanda oynatmak yerine doğrudan çözer: ekran yenileme hızına bağlı değildir, gerçek zamandan çok daha hızlıdır.
import { type ByteSource, boxes, buildSampleTable, find, readMoov, tag, u32 } from "./mp4audio";

export interface VideoTrackInfo {
  codec: string; description: Uint8Array; width: number; height: number;
  offset: Float64Array; size: Uint32Array; /** Gösterim zamanı (sn), örnek (kod çözme) sırasında. */ pts: Float64Array;
  /** Eşzamanlı (anahtar) örnek dizinleri, artan. */ sync: Uint32Array; /** Sıralı gösterim zamanları. */ sorted: Float64Array;
}

export async function readVideoTrack(file: ByteSource): Promise<VideoTrackInfo | null> {
  let v: DataView | null;
  try { v = await readMoov(file); } catch (_) { return null; }
  if (!v) return null;
  const moov = boxes(v, 0, v.byteLength)[0]; if (!moov) return null;
  for (const trak of boxes(v, moov.body, moov.end).filter((b) => b.type === "trak")) {
    const mdia = find(v, trak, "mdia"); const hdlr = mdia && find(v, mdia, "hdlr"); if (!mdia || !hdlr || tag(v, hdlr.body + 8) !== "vide") continue;
    const mdhd = find(v, mdia, "mdhd")!; const ts = v.getUint8(mdhd.body) === 1 ? u32(v, mdhd.body + 20) : u32(v, mdhd.body + 12);
    const stbl = find(v, find(v, mdia, "minf")!, "stbl")!; if (!ts || !stbl) return null;
    const stsd = find(v, stbl, "stsd")!; const ent = boxes(v, stsd.body + 8, stsd.end)[0]; if (!ent || (ent.type !== "avc1" && ent.type !== "avc3")) return null;
    const width = v.getUint16(ent.body + 24), height = v.getUint16(ent.body + 26);
    const avcC = boxes(v, ent.body + 78, ent.end).find((k) => k.type === "avcC"); if (!avcC || avcC.end - avcC.body < 7) return null;
    const hex = (i: number) => v!.getUint8(avcC.body + i).toString(16).padStart(2, "0");
    const codec = "avc1." + hex(1) + hex(2) + hex(3);
    const description = new Uint8Array(v.buffer.slice(v.byteOffset + avcC.body, v.byteOffset + avcC.end));
    const tb = buildSampleTable(v, stbl, ts); if (!tb) return null;
    const { n, size, offset, time } = tb;
    // kompozisyon ötelemesi (B kareleri) ve kodlayıcı gecikmesi
    const ctts = find(v, stbl, "ctts"); const pts = new Float64Array(time);
    if (ctts) { const ver = v.getUint8(ctts.body); const ne = u32(v, ctts.body + 4); let i = 0; for (let e = 0; e < ne; e++) { const c = u32(v, ctts.body + 8 + e * 8), o = ver === 1 ? v.getInt32(ctts.body + 12 + e * 8) : u32(v, ctts.body + 12 + e * 8); for (let k = 0; k < c && i < n; k++) pts[i++] += o / ts; } }
    let mediaTime = 0; const edts = find(v, trak, "edts"); const elst = edts && find(v, edts, "elst");
    if (elst) { const ev = v.getUint8(elst.body); const mt = ev === 1 ? Number(v.getBigInt64(elst.body + 16)) : v.getInt32(elst.body + 12); if (mt > 0) mediaTime = mt / ts; }
    for (let i = 0; i < n; i++) pts[i] -= mediaTime;
    const stss = find(v, stbl, "stss"); let sync: Uint32Array;
    if (stss) { const ne = u32(v, stss.body + 4); sync = new Uint32Array(ne); for (let i = 0; i < ne; i++) sync[i] = u32(v, stss.body + 8 + i * 4) - 1; } else { sync = new Uint32Array(n); for (let i = 0; i < n; i++) sync[i] = i; }
    return { codec, description, width, height, offset, size, pts, sync, sorted: Float64Array.from(pts).sort() };
  }
  return null;
}

/** Aralık [a, b) için kod çözmeye başlanacak anahtar kare dizini ve bitiş dizini (yeniden sıralama payıyla). */
export function videoSpan(t: VideoTrackInfo, a: number, b: number): { first: number; last: number; start: number } {
  // a anında gösterilen kare: pts <= a olan en büyük pts
  let lo = 0, hi = t.sorted.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (t.sorted[m] <= a + 1e-6) lo = m; else hi = m - 1; }
  const start = t.sorted[lo];
  let k = 0; for (let i = t.sync.length - 1; i >= 0; i--) if (t.pts[t.sync[i]] <= start + 1e-6) { k = t.sync[i]; break; }
  let last = k, over = 0;
  for (let i = k; i < t.pts.length; i++) { last = i; if (t.pts[i] >= b + 0.2) { if (++over >= 6) break; } else over = 0; }
  return { first: k, last, start };
}

/** [a, b) aralığındaki kareleri sırayla çözer ve onFrame'e verir (kare kapatma onFrame sonrası burada yapılır). onFrame false dönerse durur. */
export async function decodeVideoRange(file: ByteSource, t: VideoTrackInfo, a: number, b: number, onFrame: (f: VideoFrame, pts: number) => Promise<boolean>): Promise<{ frames: number }> {
  const { first, last, start } = videoSpan(t, a, b);
  const queue: VideoFrame[] = []; let err: Error | null = null, frames = 0, stop = false;
  const dec = new VideoDecoder({ output: (f) => { queue.push(f); }, error: (e) => { err = e; } });
  dec.configure({ codec: t.codec, description: t.description, codedWidth: t.width, codedHeight: t.height, optimizeForLatency: false });
  const pump = async () => {
    while (queue.length) {
      const f = queue.shift()!; const pts = f.timestamp / 1e6;
      if (stop || pts < start - 1e-4 || pts >= b - 1e-4) { f.close(); continue; }
      let go = false; try { go = await onFrame(f, pts); frames++; } finally { f.close(); }
      if (!go) stop = true;
    }
  };
  try {
    const WIN = 8 * 1024 * 1024; let i = first;
    while (i <= last && !stop && !err) {
      let j = i; const base = t.offset[i];
      while (j < last && t.offset[j + 1] + t.size[j + 1] - base <= WIN && t.offset[j + 1] >= base) j++;
      const buf = new Uint8Array(await file.slice(base, t.offset[j] + t.size[j]).arrayBuffer());
      for (let s = i; s <= j && !stop && !err; s++) {
        const o = t.offset[s] - base; if (o < 0 || o + t.size[s] > buf.length) { i = j + 1; break; }
        dec.decode(mkChunk(t, s, buf.subarray(o, o + t.size[s])));
        while ((dec.decodeQueueSize > 8 || queue.length > 4) && !err && !stop) { await pump(); if (dec.decodeQueueSize > 8) await new Promise((r) => setTimeout(r, 1)); }
      }
      i = j + 1; await pump();
    }
    if (!err && !stop) { await dec.flush(); await pump(); }
  } finally { queue.forEach((f) => f.close()); try { dec.close(); } catch (_) { /* kapalı */ } }
  if (err) throw err;
  return { frames };
}
const syncSet = new WeakMap<VideoTrackInfo, Set<number>>();
function mkChunk(t: VideoTrackInfo, s: number, data: Uint8Array): EncodedVideoChunk {
  let set = syncSet.get(t); if (!set) { set = new Set(t.sync); syncSet.set(t, set); }
  return new EncodedVideoChunk({ type: set.has(s) ? "key" : "delta", timestamp: Math.round(t.pts[s] * 1e6), data });
}
