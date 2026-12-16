import { describe, expect, it } from "vitest";
import { type Playlist, clipFromEvent, framesOf, makeClip, moveItem, newClipState, newPlaylist, normRange, planPlaylist, rangeIn, sanitizeClips, setCardSec, setTransSec, stopsIn } from "./model";
import type { CodeEvent } from "../code/model";

const ev = (id: number, t0: number, t1: number, note = ""): CodeEvent => ({ id, cat: "sut", t: (t0 + t1) / 2, t0, t1, tags: [], players: [], note });

describe("klip modeli (v2.6)", () => {
  it("olaydan klip: giriş/çıkış, not ve olay kimliği taşınır; video süresine kırpılır", () => {
    const st = newClipState(); const c = clipFromEvent(st, ev(7, 3, 12, "kısa pas"), "Şut 00:07", 10);
    expect(c).toMatchObject({ name: "Şut 00:07", note: "kısa pas", t0: 3, t1: 10, evId: 7, draw: true });
    expect(st.seq).toBe(2);
  });
  it("giriş/çıkış: ters girilirse düzelir, en az 0,5 sn kalır", () => {
    expect(normRange(8, 2, 30)).toEqual([2, 8]); expect(normRange(5, 5.1, 30)).toEqual([5, 5.5]); expect(normRange(29.9, 40, 30)).toEqual([29.5, 30]);
  });
  it("sıralama: moveItem sürükle-bırak mantığı", () => {
    const a = [1, 2, 3, 4]; expect(moveItem(a, 0, 2)).toBe(true); expect(a).toEqual([2, 3, 1, 4]); expect(moveItem(a, 3, 0)).toBe(true); expect(a).toEqual([4, 2, 3, 1]);
    expect(moveItem(a, 1, 1)).toBe(false); expect(moveItem(a, -1, 2)).toBe(false); expect(moveItem(a, 0, 9)).toBe(false);
  });
  it("klibe bağlı çizimler: aralığa düşen duraklar, kesişen aralık çizimleri; çizimler kapalıysa hiçbiri", () => {
    const st = newClipState(); const c = makeClip(st, "k", 10, 20, 100);
    const stops = [{ t: 5 }, { t: 10 }, { t: 15 }, { t: 20 }, { t: 21 }];
    expect(stopsIn(stops, c).map((s) => s.t)).toEqual([10, 15]);
    const objs = [{ t0: 0, t1: 9 }, { t0: 8, t1: 11 }, { t0: 19, t1: 30 }, { t0: 20, t1: 25 }, {}];
    expect(rangeIn(objs, c)).toHaveLength(2);
    c.draw = false; expect(stopsIn(stops, c)).toEqual([]); expect(rangeIn(objs, c)).toEqual([]);
  });
  it("plan: toplam süre = klipler + durak donmaları + geçişler + başlık kartları", () => {
    const st = newClipState(); const pl = newPlaylist(st);
    pl.clips.push(makeClip(st, "a", 0, 4, 60), makeClip(st, "b", 10, 16, 60), makeClip(st, "c", 20, 22, 60));
    const hold = (c: { name: string }) => (c.name === "b" ? 3 : 0);
    // varsayılan: solma 0,5 sn, kart yok
    let p = planPlaylist(pl, hold); expect(p.total).toBeCloseTo(4 + 6 + 3 + 2 + 2 * 0.5, 6);
    expect(p.segs.map((s) => s.kind)).toEqual(["clip", "fade", "clip", "fade", "clip"]);
    pl.trans = "cut"; p = planPlaylist(pl, hold); expect(p.total).toBeCloseTo(15, 6); expect(p.segs.every((s) => s.kind === "clip")).toBe(true);
    pl.trans = "fade"; setTransSec(pl, 1); pl.cards = true; setCardSec(pl, 2); p = planPlaylist(pl, hold);
    expect(p.total).toBeCloseTo(15 + 2 * 1 + 3 * 2, 6);
    // segmentler ardışık ve boşluksuz
    let at = 0; for (const s of p.segs) { expect(s.start).toBeCloseTo(at, 6); at += s.dur; } expect(at).toBeCloseTo(p.total, 6);
  });
  it("geçiş ve kart süreleri sınırlanır ve çıktı karesine yuvarlanır", () => {
    const pl = { transSec: 0, cardSec: 0 } as Playlist; setTransSec(pl, 5); setCardSec(pl, 0.1); expect(pl.transSec).toBe(1); expect(pl.cardSec).toBe(1);
    setTransSec(pl, 0.01); expect(pl.transSec).toBe(0.3); expect(framesOf(0.5)).toBe(15); expect(framesOf(0.3)).toBe(9);
  });
  it("v6 ve öncesi (clips yok) boş duruma, bozuk veri güvenli duruma döner", () => {
    expect(sanitizeClips(undefined)).toEqual({ lists: [], active: null, seq: 1 });
    const s = sanitizeClips({ lists: [{ id: 3, name: "A", clips: [{ id: 5, name: "x", t0: 9, t1: 2 }, { name: "bozuk" }], trans: "cut", transSec: 9 }], active: 99, seq: 1 });
    expect(s.lists[0].clips).toHaveLength(1); expect(s.lists[0].clips[0]).toMatchObject({ t0: 2, t1: 9, draw: true }); expect(s.lists[0].transSec).toBe(1);
    expect(s.active).toBe(3); expect(s.seq).toBeGreaterThan(5);
  });
});
