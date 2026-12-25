// MP4/MOV ses izi: dosyayı belleğe almadan (File.slice) örnek tablosunu okur, istenen aralığı AudioDecoder ile çözer.
// Uzun maçlarda tüm dosyayı çözmek yerine yalnızca klibin ses aralığı okunur. Desteklenmeyen kapsayıcı/kodek için null döner.
/** Dosya benzeri bayt kaynağı: Blob/File ya da Range isteyen URL (masaüstünde tac://). */
export interface ByteSource { size: number; slice(a: number, b: number): { arrayBuffer(): Promise<ArrayBuffer> } }
/** URL'den aralıklı okuma; Range desteklemeyen sunucuda null. */
export async function urlSource(url: string): Promise<ByteSource | null> {
  try {
    const r = await fetch(url, { headers: { Range: "bytes=0-0" } }); const m = /\/(\d+)$/.exec(r.headers.get("Content-Range") || ""); if (r.status !== 206 || !m) return null;
    return { size: Number(m[1]), slice: (a, b) => ({ arrayBuffer: async () => { const x = await fetch(url, { headers: { Range: `bytes=${a}-${b - 1}` } }); if (x.status !== 206) throw new Error("Range okunamadı"); return x.arrayBuffer(); } }) };
  } catch (_) { return null; }
}

export interface AudioTrackInfo {
  codec: string; sampleRate: number; channels: number; description: Uint8Array | null;
  /** Örnek başına dosya konumu, boyut ve çıktı zamanı (sn). */
  offset: Float64Array; size: Uint32Array; time: Float64Array; dur: number;
}

export const u32 = (v: DataView, o: number) => v.getUint32(o);
export const tag = (v: DataView, o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
export interface Box { type: string; start: number; end: number; body: number }
/** [from, to) aralığındaki kutuları sırayla listeler. */
export function boxes(v: DataView, from: number, to: number): Box[] {
  const out: Box[] = []; let p = from;
  while (p + 8 <= to) {
    let size = u32(v, p); const type = tag(v, p + 4); let body = p + 8;
    if (size === 1) { size = Number(v.getBigUint64(p + 8)); body = p + 16; } else if (size === 0) size = to - p;
    if (size < 8 || p + size > to) break;
    out.push({ type, start: p, end: p + size, body }); p += size;
  }
  return out;
}
export const find = (v: DataView, parent: Box, type: string) => boxes(v, parent.body, parent.end).find((b) => b.type === type);

/** moov kutusunu dosyada bulur (başta ya da sonda olabilir); yalnızca kutu başlıklarını okur. */
export async function readMoov(file: ByteSource): Promise<DataView | null> {
  let pos = 0;
  while (pos + 8 <= file.size) {
    const head = new DataView(await file.slice(pos, pos + 16).arrayBuffer());
    let size = u32(head, 0); const type = tag(head, 4);
    if (size === 1) size = Number(head.getBigUint64(8)); else if (size === 0) size = file.size - pos;
    if (size < 8) return null;
    if (type === "moov") { if (size > 512 * 1024 * 1024) return null; return new DataView(await file.slice(pos, pos + size).arrayBuffer()); }
    pos += size;
  }
  return null;
}

/** esds içindeki AudioSpecificConfig ve nesne türü. */
function parseEsds(v: DataView, b: Box): { oti: number; asc: Uint8Array } | null {
  let p = b.body + 4; const end = b.end; let oti = 0;
  const len = () => { let l = 0; for (let i = 0; i < 4 && p < end; i++) { const x = v.getUint8(p++); l = (l << 7) | (x & 0x7f); if (!(x & 0x80)) break; } return l; };
  while (p < end) {
    const t = v.getUint8(p++); const l = len();
    if (t === 0x03) { p += 2; const fl = v.getUint8(p++); if (fl & 0x80) p += 2; if (fl & 0x40) p += 1 + v.getUint8(p); if (fl & 0x20) p += 2; }
    else if (t === 0x04) { oti = v.getUint8(p); p += 13; }
    else if (t === 0x05) return { oti, asc: new Uint8Array(v.buffer.slice(v.byteOffset + p, v.byteOffset + p + l)) };
    else p += l;
  }
  return null;
}


/** stts/stsz/stsc/stco(co64) → örnek başına dosya konumu, boyut ve dts (sn). */
export function buildSampleTable(v: DataView, stbl: Box, ts: number): { n: number; size: Uint32Array; offset: Float64Array; time: Float64Array } | null {
  const stts = find(v, stbl, "stts"), stsz = find(v, stbl, "stsz"), stsc = find(v, stbl, "stsc"), stco = find(v, stbl, "stco") || find(v, stbl, "co64");
  if (!stts || !stsz || !stsc || !stco) return null;
  const n = u32(v, stsz.body + 8) || 0, fixed = u32(v, stsz.body + 4);
  const size = new Uint32Array(n); for (let i = 0; i < n; i++) size[i] = fixed || u32(v, stsz.body + 12 + i * 4);
  const time = new Float64Array(n); { let i = 0, dts = 0; const ne = u32(v, stts.body + 4); for (let e = 0; e < ne; e++) { const c = u32(v, stts.body + 8 + e * 8), d = u32(v, stts.body + 12 + e * 8); for (let k = 0; k < c && i < n; k++) { time[i++] = dts / ts; dts += d; } } }
  const nc = u32(v, stco.body + 4); const co64 = stco.type === "co64";
  const chunkOff = (c: number) => (co64 ? Number(v.getBigUint64(stco.body + 8 + c * 8)) : u32(v, stco.body + 8 + c * 4));
  const offset = new Float64Array(n); { const nsc = u32(v, stsc.body + 4); let i = 0;
    for (let e = 0; e < nsc && i < n; e++) {
      const first = u32(v, stsc.body + 8 + e * 12), per = u32(v, stsc.body + 12 + e * 12); const last = e + 1 < nsc ? u32(v, stsc.body + 8 + (e + 1) * 12) - 1 : nc;
      for (let c = first; c <= last && i < n; c++) { let o = chunkOff(c - 1); for (let k = 0; k < per && i < n; k++) { offset[i] = o; o += size[i]; i++; } }
    } }
  return { n, size, offset, time };
}

export async function readAudioTrack(file: ByteSource): Promise<AudioTrackInfo | null> {
  let v: DataView | null;
  try { v = await readMoov(file); } catch (_) { return null; }
  if (!v) return null;
  const moov = boxes(v, 0, v.byteLength)[0]; if (!moov) return null;
  for (const trak of boxes(v, moov.body, moov.end).filter((b) => b.type === "trak")) {
    const mdia = find(v, trak, "mdia"); const hdlr = mdia && find(v, mdia, "hdlr"); if (!mdia || !hdlr || tag(v, hdlr.body + 8) !== "soun") continue;
    const mdhd = find(v, mdia, "mdhd")!; const ver = v.getUint8(mdhd.body); const ts = ver === 1 ? u32(v, mdhd.body + 20) : u32(v, mdhd.body + 12);
    const stbl = find(v, find(v, mdia, "minf")!, "stbl")!; if (!ts || !stbl) return null;
    // örnek girişi
    const stsd = find(v, stbl, "stsd")!; const ent = boxes(v, stsd.body + 8, stsd.end)[0]; if (!ent) return null;
    const ver2 = v.getUint16(ent.body + 8); const channels = v.getUint16(ent.body + 16); const sampleRate = v.getUint16(ent.body + 24);
    const kidsAt = ent.body + 28 + (ver2 === 1 ? 16 : 0); if (ver2 > 1) return null;
    let codec = "", desc: Uint8Array | null = null;
    if (ent.type === "mp4a") {
      const es = boxes(v, kidsAt, ent.end).find((k) => k.type === "esds"); const e = es && parseEsds(v, es); if (!e) return null;
      if (e.oti === 0x40 && e.asc.length >= 2) { codec = "mp4a.40." + (e.asc[0] >> 3); desc = e.asc; }
      else if (e.oti === 0x6b || e.oti === 0x69) codec = "mp3"; else return null;
    } else if (ent.type === "Opus") {
      const d = boxes(v, kidsAt, ent.end).find((k) => k.type === "dOps"); if (!d) return null;
      const ch = v.getUint8(d.body + 1), pre = v.getUint16(d.body + 2), sr = v.getUint32(d.body + 4), gain = v.getInt16(d.body + 8);
      const h = new Uint8Array(19); const hv = new DataView(h.buffer); "OpusHead".split("").forEach((c, i) => h.set([c.charCodeAt(0)], i)); h[8] = 1; h[9] = ch; hv.setUint16(10, pre, true); hv.setUint32(12, sr, true); hv.setInt16(16, gain, true); h[18] = 0;
      codec = "opus"; desc = h;
    } else return null;
    // örnek tabloları
    const tb = buildSampleTable(v, stbl, ts); if (!tb) return null;
    const { n, size, time, offset } = tb;
    let mediaTime = 0; const edts = find(v, trak, "edts"); const elst = edts && find(v, edts, "elst");
    if (elst) { const ev = v.getUint8(elst.body); const mt = ev === 1 ? Number(v.getBigInt64(elst.body + 8 + 8)) : v.getInt32(elst.body + 8 + 4); if (mt > 0) mediaTime = mt / ts; }   // kodlayıcı gecikmesi: çıktı zamanı = dts - media_time
    for (let i = 0; i < n; i++) time[i] -= mediaTime;
    const dur = n ? time[n - 1] + (n > 1 ? time[n - 1] - time[n - 2] : 0) : 0;
    return { codec, sampleRate: sampleRate || 48000, channels: Math.max(1, channels), description: desc, offset, size, time, dur };
  }
  return null;
}

/** Zaman aralığı [a, b] için gereken örnek dizini (öncesinde ısınma örnekleri de dahil). */
export function sampleRange(t: AudioTrackInfo, a: number, b: number, preroll = 3): [number, number] {
  const n = t.time.length; let lo = 0, hi = n - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (t.time[m] <= a) lo = m; else hi = m - 1; }
  const first = Math.max(0, lo - preroll); let last = lo; while (last < n - 1 && t.time[last] < b) last++;
  return [first, last];
}
/** Bitişik örnekleri tek okumada birleştirir (aradaki video verisini okumamak için ayrı parçalar halinde). */
export function readRuns(t: AudioTrackInfo, first: number, last: number): { from: number; to: number; start: number; end: number }[] {
  const runs: { from: number; to: number; start: number; end: number }[] = [];
  for (let i = first; i <= last; i++) {
    const r = runs[runs.length - 1];
    if (r && r.end === t.offset[i]) { r.to = i; r.end += t.size[i]; } else runs.push({ from: i, to: i, start: t.offset[i], end: t.offset[i] + t.size[i] });
  }
  return runs;
}

/** [a, b] sn aralığının sesini çözer: kanal başına Float32Array (örnekleme hızı = t.sampleRate, uzunluk = round((b-a)*hız)). */
export async function decodeAudioRange(file: ByteSource, t: AudioTrackInfo, a: number, b: number, outCh: number): Promise<Float32Array[]> {
  const SR = t.sampleRate, N = Math.max(0, Math.round((b - a) * SR)); const out = [...Array(outCh)].map(() => new Float32Array(N));
  if (N === 0) return out;
  const [first, last] = sampleRange(t, a, b);
  const dec = new AudioDecoder({
    output: (ad) => {
      const pos = Math.round((ad.timestamp / 1e6 - a) * SR), frames = ad.numberOfFrames;
      for (let c = 0; c < outCh; c++) {
        const tmp = new Float32Array(frames); ad.copyTo(tmp, { planeIndex: Math.min(c, ad.numberOfChannels - 1), format: "f32-planar" });
        const from = Math.max(0, -pos), to = Math.min(frames, N - pos); if (to > from) out[c].set(tmp.subarray(from, to), pos + from);
      }
      ad.close();
    },
    error: (e) => { err = e; },
  });
  let err: Error | null = null;
  dec.configure({ codec: t.codec, sampleRate: SR, numberOfChannels: t.channels, ...(t.description ? { description: t.description } : {}) });
  for (const r of readRuns(t, first, last)) {
    const buf = new Uint8Array(await file.slice(r.start, r.end).arrayBuffer()); let o = 0;
    for (let i = r.from; i <= r.to; i++) { dec.decode(new EncodedAudioChunk({ type: "key", timestamp: Math.round(t.time[i] * 1e6), data: buf.subarray(o, o + t.size[i]) })); o += t.size[i]; }
    if (err) break;
  }
  if (!err) await dec.flush();
  try { dec.close(); } catch (_) { /* kapalı */ }
  if (err) throw err;
  return out;
}
