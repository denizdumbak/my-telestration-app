import { describe, expect, it } from "vitest";
import { countMatrix, emptyFilter, filterEvents, footballButtons, intervalFor, keyConflict, newCodeState, parseTemplate, exportTemplate, press } from "./model";
import { eventsToCsv, eventsToXml, importCsv, importXml, parseCsv } from "./io";

const st = () => newCodeState();
const btn = (s: ReturnType<typeof st>, id: string) => s.buttons.find((b) => b.id === id)!;

describe("lead/lag hesabı", () => {
  it("ön ve arka süre uygulanır, 0 ve süreye kırpılır", () => {
    expect(intervalFor(10, 6, 3, 100)).toEqual([4, 13]);
    expect(intervalFor(2, 6, 3, 100)).toEqual([0, 5]);
    expect(intervalFor(98, 6, 3, 100)).toEqual([92, 100]);
    expect(intervalFor(5, -1, -2, 0)).toEqual([5, 5]);
  });
  it("hazır şablon: 10 futbol kodu, benzersiz kısayol", () => {
    const b = footballButtons(); expect(b).toHaveLength(10);
    expect(new Set(b.map((x) => x.key)).size).toBe(10);
    expect(b.map((x) => x.name)).toEqual(expect.arrayContaining(["Pres", "Top kaybı", "Top kazanımı", "Şut", "Korner", "Serbest vuruş", "Geçiş H→S", "Geçiş S→H", "Duran top", "Gol"]));
  });
  it("kısayol çakışması bulunur", () => { const s = st(); expect(keyConflict(s.buttons, "gol", "1")).toBe("Pres"); expect(keyConflict(s.buttons, "pres", "1")).toBeNull(); });
});

describe("olay kaydı", () => {
  it("anlık düğme: her basış ön/arka süreli yeni olay", () => {
    const s = st(); const b = btn(s, "sut");
    const a = press(s, b, 30, 120), c = press(s, b, 30, 120);
    expect(s.events).toHaveLength(2); expect([a.ev.t0, a.ev.t1]).toEqual([22, 34]); expect(c.ev.id).not.toBe(a.ev.id);
  });
  it("toggle düğme: ilk basış açar, ikinci kapatır", () => {
    const s = st(); const b = btn(s, "pres"); b.lag = 1;
    const o = press(s, b, 20, 120); expect(o.closed).toBe(false); expect(o.ev.open).toBe(true); expect(o.ev.t0).toBe(18);
    const c = press(s, b, 27.5, 120); expect(c.closed).toBe(true); expect(c.ev).toBe(o.ev); expect(c.ev.open).toBe(false); expect(c.ev.t1).toBe(28.5);
    expect(s.events).toHaveLength(1);
    expect(press(s, b, 40, 120).closed).toBe(false); expect(s.events).toHaveLength(2);
  });
  it("kurulu etiket ve oyuncular olaya eklenir", () => {
    const s = st(); const r = press(s, btn(s, "gol"), 50, 120, { tags: ["Başarılı"], players: ["A9"] });
    expect(r.ev.tags).toEqual(["Başarılı"]); expect(r.ev.players).toEqual(["A9"]);
  });
});

describe("süzgeç ve veri sayımı", () => {
  const s = st();
  press(s, btn(s, "sut"), 10, 100, { tags: ["Başarılı"], players: ["A9"] });
  press(s, btn(s, "sut"), 20, 100, { tags: ["Başarısız"], players: ["A10"] });
  press(s, btn(s, "gol"), 30, 100, { tags: ["Başarılı"], players: ["A9"] });
  it("kategori, oyuncu, etiket (grup içinde ya da, gruplar arasında ve)", () => {
    expect(filterEvents(s.events, emptyFilter())).toHaveLength(3);
    expect(filterEvents(s.events, { cats: ["sut"], players: [], tags: [] })).toHaveLength(2);
    expect(filterEvents(s.events, { cats: [], players: ["A9"], tags: [] })).toHaveLength(2);
    expect(filterEvents(s.events, { cats: ["sut"], players: ["A9"], tags: ["Başarılı"] })).toHaveLength(1);
    expect(filterEvents(s.events, { cats: ["sut", "gol"], players: [], tags: ["Başarılı", "Başarısız"] })).toHaveLength(3);
  });
  it("veri matrisi sayımı (kategori × oyuncu)", () => {
    const m = countMatrix(s.events, "players"); expect(m.rows.get("sut")!.get("A9")).toBe(1); expect(m.cols.sort()).toEqual(["A10", "A9"]);
  });
});

describe("CSV ve XML gidiş-dönüş", () => {
  const make = () => {
    const s = st(); s.roster.push({ id: "A9", team: "A", no: 9, name: "Ali, \"Kral\" Veli", pos: "ST" });
    press(s, btn(s, "sut"), 10.25, 100, { tags: ["Başarılı", "Sol"], players: ["A9"] });
    const p = press(s, btn(s, "pres"), 40, 100); p.ev.note = "iki\nsatır, \"tırnaklı\" & <not>"; press(s, btn(s, "pres"), 44, 100);
    press(s, btn(s, "gol"), 70, 100);
    return s;
  };
  const key = (e: { cat: string; t0: number; t1: number; tags: string[]; players: string[]; note: string }) => JSON.stringify([e.cat, e.t0, e.t1, e.tags, e.players, e.note]);
  it("CSV", () => {
    const s = make(); const csv = eventsToCsv(s); expect(parseCsv(csv)[0]).toHaveLength(9);
    const fresh = st(); fresh.roster = []; const r = importCsv(csv, fresh);
    expect(r.events.map(key)).toEqual([...s.events].sort((a, b) => a.t0 - b.t0).map(key));
    expect(r.roster.find((p) => p.id === "A9")!.name).toBe("Ali, \"Kral\" Veli");
  });
  it("XML (Sportscode instance biçimi)", () => {
    const s = make(); const xml = eventsToXml(s, "maç.mp4");
    expect(xml).toContain("<ALL_INSTANCES>"); expect(xml).toContain("<instance>"); expect(xml).toContain("<code>Şut</code>");
    const fresh = st(); const r = importXml(xml, fresh);
    expect(r.events.map(key)).toEqual([...s.events].sort((a, b) => a.t0 - b.t0).map(key));
    expect(r.roster.find((p) => p.id === "A9")!.pos).toBe("ST");
  });
  it("bilinmeyen kategori içe aktarılınca yeni kod olur, renk XML'den gelir", () => {
    const xml = `<file><ALL_INSTANCES><instance><ID>1</ID><start>5</start><end>9</end><code>Ofsayt</code></instance></ALL_INSTANCES><ROWS><row><code>Ofsayt</code><R>65535</R><G>0</G><B>0</B></row></ROWS></file>`;
    const r = importXml(xml, st()); const nb = r.buttons.find((b) => b.name === "Ofsayt")!;
    expect(nb.color).toBe("#ff0000"); expect(r.events[0].cat).toBe(nb.id);
  });
  it("hatalı dosyalar reddedilir", () => { expect(() => importCsv("a,b\n1,2", st())).toThrow(); expect(() => importXml("<x/>", st())).toThrow(); });
});

describe("şablon JSON", () => {
  it("dışa ve içe aktarma korunur; bozuk alanlar düzeltilir", () => {
    const s = st(); s.buttons[0].lead = 4.5; const t = parseTemplate(exportTemplate(s));
    expect(t.buttons).toEqual(s.buttons); expect(t.tagGroups).toEqual(s.tagGroups);
    const w = parseTemplate(JSON.stringify({ app: "taktik-alan-cizici", kind: "code-template", buttons: [{ name: "X", color: "kırmızı", key: "AB", lead: -3, mode: "?" }, { name: "X" }] }));
    expect(w.buttons[0]).toMatchObject({ color: "#ffffff", key: "a", lead: 0, mode: "moment" }); expect(w.buttons[1].id).not.toBe(w.buttons[0].id);
    expect(() => parseTemplate("{}")).toThrow();
  });
});
