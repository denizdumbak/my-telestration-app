import { describe, expect, it } from "vitest";
import { clipsToEvents, defaultAutoOptions, parseMatchCsv, possessionSpells, suggestClips, toVideo, zoneOf } from "./auto";
import { newCodeState } from "./model";

const HEAD = "game,period,minute,second,type,outcome_type,team,player,x,y";
// Hull (H) 10 sn topa sahip (kendi yarı sahası), sonra Spurs (S) topu alır (S koordinatı: 80 -> Hull'a göre 20), Hull geri kazanır
const csv = [HEAD,
  "m,FirstHalf,1,0,Pass,Successful,H,a,20,50", "m,FirstHalf,1,3,Pass,Successful,H,b,30,50", "m,FirstHalf,1,6,Pass,Unsuccessful,H,c,45,50",
  "m,FirstHalf,1,8,BallRecovery,Successful,S,d,60,50", "m,FirstHalf,1,10,Pass,Successful,S,e,75,40", "m,FirstHalf,1,14,Pass,Successful,S,f,82,40",
  "m,FirstHalf,1,17,Tackle,Successful,H,g,15,40", "m,FirstHalf,1,20,Pass,Successful,H,h,25,40", "m,FirstHalf,1,25,Pass,Successful,H,i,40,40",
  "m,SecondHalf,46,0,Pass,Successful,S,j,50,50", "m,SecondHalf,46,4,Pass,Successful,S,k,60,50", "m,SecondHalf,46,8,Foul,Unsuccessful,H,l,40,50",
].join("\n");

describe("otomatik kodlama (olay verisi)", () => {
  it("CSV okur, takımları bulur", () => {
    const m = parseMatchCsv(csv); expect(m.events.length).toBe(12); expect(m.teams.sort()).toEqual(["H", "S"]);
    expect(m.events[0]).toMatchObject({ period: 1, sec: 60, team: "H", ok: true });
    expect(() => parseMatchCsv("a,b\n1,2")).toThrow("not-match-events");
  });
  it("sahiplik dizileri takım değişince bölünür, müdahale topu kazandırır, faul etkilemez", () => {
    const m = parseMatchCsv(csv); const o = defaultAutoOptions("H");
    const sp = possessionSpells(m.events, "H", { minSpell: 0, minEvents: 0 });
    expect(sp.map((s) => s.team)).toEqual(["H", "S", "H", "S"]);
    expect(sp[1]).toMatchObject({ start: 68, end: 74, n: 3 });
    expect(o.minSpell).toBe(3);
  });
  it("bölge: rakip konumu çevrilir, çoğunluk bölgesi seçilir, ters numaralama", () => {
    const m = parseMatchCsv(csv); const sp = possessionSpells(m.events, "H", { minSpell: 0, minEvents: 0 });
    // Spurs x=60,75,82 -> Hull perspektifi 40,25,18 -> çoğunluk 1. bölge (x<33)
    expect(zoneOf(sp[1].xs, defaultAutoOptions())).toBe(1);
    expect(zoneOf(sp[1].xs, { ...defaultAutoOptions(), zoneReverse: true })).toBe(3);
    expect(zoneOf([], defaultAutoOptions())).toBeNull();
  });
  it("video eşleme: devre ofseti uygulanır", () => {
    expect(toVideo(1, 68, { 1: 120, 2: 3000 })).toBe(188); expect(toVideo(2, 2760, { 1: 120, 2: 3000 })).toBe(3060);
  });
  it("klip önerileri: ön/arka süre, geçiş uzantısı, ofset, birleştirme", () => {
    const m = parseMatchCsv(csv); const o = { ...defaultAutoOptions("H"), offset: { 1: 100, 2: 3000 }, minSpell: 0, minEvents: 0, mergeGap: 0 };
    const c = suggestClips(m.events, o);
    const wo = c.filter((x) => x.kind === "without"); expect(wo.length).toBe(2);
    // ilk topsuz dizi: maç 68-74 sn -> video 168-174; 3 sn ön, max(5,10)=10 sn arka
    expect(wo[0]).toMatchObject({ t0: 165, t1: 184, zone: 1 });
    const only = suggestClips(m.events, { ...o, include: { with: false, without: true } }); expect(only.every((x) => x.kind === "without")).toBe(true);
  });
  it("yakın klipler birleşir, video süresiyle kırpılır", () => {
    const m = parseMatchCsv(csv);
    const o = { ...defaultAutoOptions("H"), offset: { 1: 0, 2: 3000 }, minSpell: 0, minEvents: 0, mergeGap: 100, include: { with: true, without: false }, videoDuration: 70 };
    const c = suggestClips(m.events, o); expect(c.length).toBe(1); expect(Math.max(...c.map((x) => x.t1))).toBeLessThanOrEqual(70);
  });
  it("kısa gürültü dizisi komşuya katılır", () => {
    const m = parseMatchCsv([HEAD, "m,FirstHalf,1,0,Pass,Successful,H,a,20,50", "m,FirstHalf,1,2,Pass,Successful,H,b,30,50", "m,FirstHalf,1,3,Pass,Successful,S,x,60,50", "m,FirstHalf,1,4,Pass,Successful,H,c,40,50", "m,FirstHalf,1,9,Pass,Successful,H,d,45,50"].join("\n"));
    expect(possessionSpells(m.events, "H", { minSpell: 3, minEvents: 2 }).length).toBe(1);
    expect(possessionSpells(m.events, "H", { minSpell: 0, minEvents: 0 }).length).toBe(3);
  });
  it("Kodla olaylarına çevirir: kodlar ve bölge etiketleri eklenir, kimlikler sürer", () => {
    const st = newCodeState(); st.seq = 7; const m = parseMatchCsv(csv);
    const c = suggestClips(m.events, { ...defaultAutoOptions("H"), minSpell: 0, minEvents: 0 });
    const r = clipsToEvents(c, st);
    expect(r.events[0].id).toBe(7); expect(r.buttons.map((b) => b.id)).toEqual(expect.arrayContaining(["toplu-oyun", "topsuz-oyun"]));
    expect(r.tagGroups.find((g) => g.id === "otobolge")!.tags).toEqual(["1. bölge", "2. bölge", "3. bölge"]);
    expect(r.events.find((e) => e.cat === "topsuz-oyun")!.tags[0]).toMatch(/bölge$/);
    expect(clipsToEvents(c, { ...st, buttons: r.buttons, tagGroups: r.tagGroups }).buttons.length).toBe(r.buttons.length);
  });
});
