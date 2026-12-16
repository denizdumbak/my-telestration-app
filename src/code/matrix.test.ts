import { describe, expect, it } from "vitest";
import { type CodeEvent, type CodeState, newCodeState } from "./model";
import { axisList, buildMatrix, matrixCsv } from "./matrix";

const mk = (id: number, cat: string, tags: string[], players: string[]): CodeEvent => ({ id, cat, t: id, t0: id, t1: id + 2, tags, players, note: "" });
const st = (): CodeState => {
  const s = newCodeState(); s.roster = [{ id: "A9", team: "A", no: 9, name: "", pos: "" }, { id: "A10", team: "A", no: 10, name: "", pos: "" }];
  s.events = [mk(1, "sut", ["Başarılı", "Hücum"], ["A9"]), mk(2, "sut", ["Başarısız"], ["A9", "A10"]), mk(3, "gol", ["Başarılı", "Hücum"], ["A10"]), mk(4, "pres", [], [])];
  return s;
};
describe("veri matrisi (v2.6)", () => {
  it("eksenler: kod, oyuncu, tüm etiketler ve her etiket grubu", () => {
    expect(axisList(st()).map((a) => a.axis)).toEqual(["cat", "player", "tag", "grp:sonuc", "grp:bolge", "grp:koridor"]);
  });
  it("kod × oyuncu: çok oyunculu olay her oyuncu hücresinde sayılır, oyuncusuz olay (yok) sütununda", () => {
    const s = st(); const m = buildMatrix(s.events, "cat", "player", s);
    expect(m.rows.map((r) => r.v)).toEqual(["pres", "sut", "gol"].sort((a, b) => s.buttons.findIndex((x) => x.id === a) - s.buttons.findIndex((x) => x.id === b)));
    expect(m.cols.map((c) => c.label)).toEqual(["A 9", "A 10", "(yok)"]);
    const sut = m.rows.findIndex((r) => r.v === "sut"); expect(m.n[sut]).toEqual([2, 1, 0]); expect(m.rowTot[sut]).toBe(2);
    expect(m.ids[sut][0]).toEqual([1, 2]); expect(m.total).toBe(4);
  });
  it("kod × etiket grubu (bölge): yalnızca o gruba ait etiketler", () => {
    const s = st(); const m = buildMatrix(s.events, "cat", "grp:bolge", s);
    expect(m.cols.map((c) => c.v)).toEqual(["Hücum", ""]);
    const gol = m.rows.findIndex((r) => r.v === "gol"); expect(m.n[gol]).toEqual([1, 0]);
    const sut = m.rows.findIndex((r) => r.v === "sut"); expect(m.n[sut]).toEqual([1, 1]);
  });
  it("oyuncu × etiket: eksenler yer değiştirebilir", () => {
    const s = st(); const m = buildMatrix(s.events, "player", "tag", s);
    expect(m.rows.map((r) => r.label)).toEqual(["A 9", "A 10", "(yok)"]);
    const a9 = 0; expect(m.cols.map((c) => c.v)).toEqual(["Başarılı", "Başarısız", "Hücum", ""]);
    expect(m.n[a9]).toEqual([1, 1, 1, 0]);
  });
  it("CSV: başlık, satırlar, toplam satırı; virgüllü adlar tırnaklanır", () => {
    const s = st(); s.buttons[3].name = "Şut, uzak"; const m = buildMatrix(s.events, "cat", "player", s);
    const lines = matrixCsv(m, "Kod", "Oyuncu").split("\r\n");
    expect(lines[0]).toBe("Kod \\ Oyuncu,A 9,A 10,(yok),Toplam");
    expect(lines.some((l) => l.startsWith('"Şut, uzak",2,1,0,2'))).toBe(true);
    expect(lines[lines.length - 1]).toBe("Toplam,2,2,1,4");
  });
});
