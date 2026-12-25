import { describe, expect, it } from "vitest";
import { buildAutoLists, dedupeRanges, installAutoLists } from "./auto-list";
import { newClipState } from "./model";
import type { CodeEvent } from "../code/model";

const ev = (id: number, cat: string, t0: number, t1: number, zone?: number): CodeEvent => ({ id, cat, t: t0, t0, t1, tags: zone ? [`${zone}. bölge`] : [], players: [], note: "", auto: "x" });
const evs = [ev(1, "topsuz-oyun", 10, 30, 1), ev(2, "topsuz-oyun", 25, 45, 1), ev(3, "toplu-oyun", 40, 60, 2), ev(4, "topsuz-oyun", 100, 110, 3), ev(5, "topsuz-oyun", 105, 108, 3), { ...ev(6, "sut", 5, 9), auto: undefined }];

describe("otomatik klip listesi", () => {
  it("üst üste binen kliplerde aynı saniyeler tekrar etmez", () => {
    const r = dedupeRanges([{ t0: 10, t1: 30 }, { t0: 25, t1: 45 }, { t0: 26, t1: 40 }, { t0: 44.9, t1: 45.2 }]);
    expect(r.items.map((x) => [x.t0, x.t1])).toEqual([[10, 30], [30, 45]]); expect(r.dropped).toBe(2); expect(r.trimmed).toBe(19.1);
    for (let i = 1; i < r.items.length; i++) expect(r.items[i].t0).toBeGreaterThanOrEqual(r.items[i - 1].t1);
  });
  it("tek liste: yalnızca otomatik olaylar, maç sırası, tür ve bölge süzgeci", () => {
    const st = newClipState();
    const all = buildAutoLists(st, evs, { kinds: ["toplu-oyun", "topsuz-oyun"], zones: [], split: "one" }, 3000);
    expect(all.lists).toHaveLength(1); expect(all.lists[0].clips.map((c) => [c.t0, c.t1])).toEqual([[10, 30], [30, 45], [45, 60], [100, 110]]);   // olay 5, olay 4'ün içinde kaldığı için düştü
    const z1 = buildAutoLists(st, evs, { kinds: ["topsuz-oyun"], zones: [1], split: "one" }, 3000);
    expect(z1.lists[0].clips.map((c) => c.name)).toEqual(["Topsuz · 1. bölge", "Topsuz · 1. bölge"]); expect(z1.total).toBe(35);
  });
  it("ayrı listeler: türe göre ve tür+bölgeye göre; yeniden kurmada eski otomatik listeler yenilenir", () => {
    const st = newClipState(); const manual = { id: 0, name: "Elle", clips: [], trans: "cut" as const, transSec: 0.5, cards: false, cardSec: 2 }; st.lists.push(manual);
    const byKind = buildAutoLists(st, evs, { kinds: ["toplu-oyun", "topsuz-oyun"], zones: [], split: "kind" }, 3000);
    expect(byKind.lists.map((l) => l.name).sort()).toEqual(["Oto · Toplu", "Oto · Topsuz"]);
    installAutoLists(st, byKind.lists); expect(st.lists.map((l) => l.name)).toContain("Elle"); expect(st.lists).toHaveLength(3);
    const kz = buildAutoLists(st, evs, { kinds: ["toplu-oyun", "topsuz-oyun"], zones: [], split: "kind-zone" }, 3000);
    expect(kz.lists.map((l) => l.name).sort()).toEqual(["Oto · Toplu · 2. bölge", "Oto · Topsuz · 1. bölge", "Oto · Topsuz · 3. bölge"]);
    installAutoLists(st, kz.lists); expect(st.lists).toHaveLength(4); expect(st.lists.filter((l) => l.name.startsWith("Oto · "))).toHaveLength(3);
  });
});
