import { describe, expect, it } from "vitest";
import { applyAuto, autoUntouched, clearAuto, clipsToEvents, periodReport, defaultAutoOptions, extractJsonObject, forGame, parseMatchCsv, parseMatchHtml, possessionSpells, suggestClips, toVideo, zoneOf } from "./auto";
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
    const c = suggestClips(m.events, { ...defaultAutoOptions("H"), offset: { 1: 0 }, minSpell: 0, minEvents: 0 });
    const r = clipsToEvents(c, st);
    expect(r.events[0].id).toBe(7); expect(r.buttons.map((b) => b.id)).toEqual(expect.arrayContaining(["toplu-oyun", "topsuz-oyun"]));
    expect(r.tagGroups.find((g) => g.id === "otobolge")!.tags).toEqual(["1. bölge", "2. bölge", "3. bölge"]);
    expect(r.events.find((e) => e.cat === "topsuz-oyun")!.tags[0]).toMatch(/bölge$/);
    expect(clipsToEvents(c, { ...st, buttons: r.buttons, tagGroups: r.tagGroups }).buttons.length).toBe(r.buttons.length);
  });

  const page = (extra = "") => `<html><head><script>var a = {x: 1};</script></head><body><script>require.config.params["args"] = {
    matchId: 1900001, matchCentreData: {"home":{"teamId":10,"name":"Hull City {H}"},"away":{"teamId":20,"name":"Tottenham \\"Spurs\\""},"startDate":"2026-08-15T00:00:00","ftScore":"0 : 2",
    "playerIdNameDictionary":{"7":"Oyuncu A"},"events":[
      {"id":1,"minute":0,"second":3,"teamId":10,"playerId":7,"x":20.5,"y":50,"period":{"value":1,"displayName":"FirstHalf"},"type":{"value":1,"displayName":"Pass"},"outcomeType":{"value":1,"displayName":"Successful"}},
      {"id":2,"minute":0,"second":9,"teamId":20,"x":70,"y":40,"period":{"value":1,"displayName":"FirstHalf"},"type":{"value":1,"displayName":"Pass"},"outcomeType":{"value":1,"displayName":"Successful"}},
      {"id":3,"minute":0,"second":0,"teamId":10,"period":{"value":16,"displayName":"PreMatch"},"type":{"value":32,"displayName":"Start"},"outcomeType":{"value":1,"displayName":"Successful"}}
    ]}, matchCentreEventTypeJson: {"Pass":1} }; ${extra}</script></body></html>`;
  it("kaydedilmiş maç sayfasından olay ve maç bilgisi okur (kod çalıştırmadan, dizge içindeki parantezlere dayanıklı)", () => {
    const m = parseMatchHtml(page());
    expect(m.info).toMatchObject({ home: "Hull City {H}", away: 'Tottenham "Spurs"', date: "2026-08-15", score: "0 : 2" });
    expect(m.events.length).toBe(2); expect(m.events[0]).toMatchObject({ period: 1, sec: 3, team: "Hull City {H}", player: "Oyuncu A", x: 20.5, ok: true });
    expect(m.events[1].team).toBe('Tottenham "Spurs"'); expect(m.teams.length).toBe(2);
  });
  it("sayfada veri yoksa anlaşılır hata verir; betik çalıştırılmaz", () => {
    expect(() => parseMatchHtml("<html><body>Just a moment...</body></html>")).toThrow("no-match-data");
    expect(extractJsonObject('x = { matchCentreData: {"a": {"b": 1}} }', "matchCentreData")).toEqual({ a: { b: 1 } });
    expect(extractJsonObject('matchCentreData: {bozuk', "matchCentreData")).toBeNull();
  });
  it("CSV'de birden çok maç varsa maç seçilir", () => {
    const two = [HEAD, "A-B,FirstHalf,0,1,Pass,Successful,H,a,20,50", "A-B,FirstHalf,0,5,Pass,Successful,S,b,60,50", "C-D,FirstHalf,0,1,Pass,Successful,X,a,20,50", "C-D,FirstHalf,0,5,Pass,Successful,Y,b,60,50"].join("\n");
    const d = parseMatchCsv(two); expect(d.games).toEqual(["A-B", "C-D"]);
    expect(forGame(d, "C-D").teams.sort()).toEqual(["X", "Y"]); expect(forGame(d, "A-B").events.length).toBe(2);
  });

  it("şut/gol içeren tek olaylık dizi gürültü sayılıp komşuya katılmaz", () => {
    const m = parseMatchCsv([HEAD, "m,FirstHalf,0,0,Pass,Successful,S,a,60,50", "m,FirstHalf,0,1,Pass,Successful,S,b,62,50", "m,FirstHalf,0,10,Goal,Successful,H,c,85,50", "m,FirstHalf,0,60,Pass,Successful,S,d,50,50", "m,FirstHalf,0,62,Pass,Successful,S,e,52,50"].join("\n"));
    const sp = possessionSpells(m.events, "H", { minSpell: 3, minEvents: 2 });
    expect(sp.map((s) => s.team)).toEqual(["S", "H", "S"]); expect(sp[1].key).toBe(true);
  });
  it("bölge değişince klip bölünür; kısa parça öncekine katılır; kapalıyken tek klip", () => {
    const rows = [HEAD]; const xs = [10, 12, 15, 20, 50, 55, 52, 54, 80, 85, 82]; // S'nin x'i; H perspektifinde 100-x
    xs.forEach((x, i) => rows.push(`m,FirstHalf,0,${i * 3},Pass,Successful,S,a,${100 - x},50`));
    const m = parseMatchCsv(rows.join("\n")); const o = { ...defaultAutoOptions("H"), offset: { 1: 0 }, lead: 0, lag: 0, transition: 0, mergeGap: 0, minSpell: 0, minEvents: 0, include: { with: false, without: true } };
    const c = suggestClips(m.events, o); expect(c.map((x) => x.zone)).toEqual([1, 2, 3]);
    expect(suggestClips(m.events, { ...o, splitZones: false }).length).toBe(1);
    expect(suggestClips(m.events, { ...o, minSegment: 20 }).length).toBe(1);
  });

  // iki devrelik, gerçek süreli akış: 1. devre 0-2900 sn, 2. devre 2700-5760 sn maç saati; video 1. devre 120 sn, 2. devre 3300 sn'de başlar
  const fullMatch = () => {
    const rows = [HEAD]; let t = 0;
    for (const [period, name, from, to] of [[1, "FirstHalf", 0, 2900], [2, "SecondHalf", 2700, 5760]] as const) {
      for (t = from; t < to; t += 7) { const home = Math.floor(t / 70) % 2 === 0; rows.push(`m,${name},${Math.floor(t / 60)},${t % 60},Pass,Successful,${home ? "H" : "S"},p,${home ? 30 + (t % 40) : 70 - (t % 40)},50`); void period; }
    }
    return parseMatchCsv(rows.join("\n"));
  };
  it("iki devreli akış: ofsetler uygulanır, klipler sıralı, 2. devre 1. devrenin üstüne binmez", () => {
    const m = fullMatch(); const o = { ...defaultAutoOptions("H"), offset: { 1: 120, 2: 3300 }, videoDuration: 6600 };
    const c = suggestClips(m.events, o); const p1 = c.filter((x) => x.period === 1), p2 = c.filter((x) => x.period === 2);
    expect(p1.length).toBeGreaterThan(10); expect(p2.length).toBeGreaterThan(10);
    expect(Math.min(...p1.map((x) => x.t0))).toBeGreaterThanOrEqual(117); expect(Math.max(...p1.map((x) => x.t1))).toBeLessThanOrEqual(120 + 2900 + 10 + 1);
    expect(Math.min(...p2.map((x) => x.t0))).toBeGreaterThanOrEqual(3300 - 3); expect(Math.max(...p2.map((x) => x.t1))).toBeGreaterThan(6000);
    expect(Math.max(...p1.map((x) => x.t1))).toBeLessThan(Math.min(...p2.map((x) => x.t0)));
    expect(periodReport(m.events, o)).toMatchObject({ periods: [1, 2], missing: [], warn: [] });
  });
  it("işaretlenmeyen devre için klip üretilmez ve raporda görünür; 2. devre erken işaretlenirse uyarır", () => {
    const m = fullMatch(); const only1 = { ...defaultAutoOptions("H"), offset: { 1: 120 } };
    const c = suggestClips(m.events, only1); expect(c.length).toBeGreaterThan(10); expect(c.every((x) => x.period === 1)).toBe(true);
    expect(periodReport(m.events, only1).missing).toEqual([2]);
    expect(suggestClips(m.events, defaultAutoOptions("H")).length).toBe(0); expect(periodReport(m.events, defaultAutoOptions("H")).missing).toEqual([1, 2]);
    const early = periodReport(m.events, { offset: { 1: 120, 2: 500 } }); expect(early.warn.length).toBe(1); expect(early.warn[0]).toMatch(/1\. devrenin bitişinden/);
  });
  it("otomatik olaylar: yeniden eklemede kopya olmaz, elle kodlanan ve düzeltilen olaylar korunur, temizle yalnızca dokunulmamışları siler", () => {
    const st = newCodeState(); const m = fullMatch(); const o = { ...defaultAutoOptions("H"), offset: { 1: 120, 2: 3300 } };
    const run = () => { const r = clipsToEvents(suggestClips(m.events, o), st); return applyAuto(st, r.events, r.buttons, r.tagGroups); };
    const hand = { id: st.seq++, cat: "sut", t: 50, t0: 40, t1: 55, tags: [], players: [], note: "elle" }; st.events.push(hand);
    const a = run(); expect(a.added).toBeGreaterThan(20); const n1 = st.events.length; expect(n1).toBe(a.added + 1);
    const again = run(); expect(again.removed).toBe(a.added); expect(st.events.length).toBe(n1);           // ikinci kopya yok
    const auto = st.events.filter((e) => e.auto != null); const edited = auto[0], tagged = auto[1];
    edited.t1 += 3; tagged.note = "düzeltildi"; expect(autoUntouched(edited)).toBe(false);
    const third = run(); expect(third.removed).toBe(auto.length - 2); expect(third.skipped).toBe(2);             // düzeltilenler kalır, çakışan yenileri atlanır
    expect(st.events).toContain(edited); expect(st.events).toContain(tagged); expect(st.events).toContain(hand);
    expect(st.events.length).toBe(n1); const ids = st.events.map((e) => e.id); expect(new Set(ids).size).toBe(ids.length);
    expect(clearAuto(st)).toBe(auto.length - 2); expect(st.events.filter((e) => e.auto != null).length).toBe(2); expect(st.events).toContain(hand);
  });
});
