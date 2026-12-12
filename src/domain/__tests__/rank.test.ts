import { describe, expect, it } from "bun:test";
import { matchScore, normalizeText, rankByMatch } from "../rank";

describe("matchScore", () => {
  it("scores exact > prefix > word-start > substring > none", () => {
    expect(matchScore("carlos", "carlos")).toBe(100);
    expect(matchScore("carlos paiao", "carlos")).toBe(80);
    expect(matchScore("agrupamento carlos", "carlos")).toBe(60);
    expect(matchScore("descarlosado", "carlos")).toBe(40);
    expect(matchScore("nothing", "carlos")).toBe(0);
  });

  it("is accent- and case-insensitive", () => {
    expect(matchScore("Carlos Paião", "paiao")).toBe(60);
    expect(matchScore("PAIÃO", "paião")).toBe(100);
  });
});

describe("matchScore in other scripts", () => {
  it("recognises a word start in Cyrillic, Hebrew and kana (no ASCII \\b)", () => {
    expect(matchScore("Группа Би-2", "би")).toBe(60);
    expect(matchScore("שלום עולם", "עולם")).toBe(60);
    expect(matchScore("愛 東京 物語", "東京")).toBe(60);
    // A match inside a word is still only a substring.
    expect(matchScore("Группа", "руп")).toBe(40);
  });

  it("keeps punctuation inside the term and a word start after punctuation", () => {
    expect(matchScore("AC/DC", "ac/dc")).toBe(100);
    expect(matchScore("Back in Black - AC/DC", "ac/dc")).toBe(60);
    expect(matchScore("Би-2", "би-2")).toBe(100);
  });

  it("does not fold kana voicing marks or split Hangul syllables", () => {
    expect(matchScore("ガ", "カ")).toBe(0);
    expect(matchScore("한국", "하")).toBe(0);
    expect(matchScore("한국", "한")).toBe(80);
  });

  it("folds Latin accents and the Cyrillic breve", () => {
    expect(normalizeText("Paião")).toBe("paiao");
    expect(normalizeText("Йога")).toBe("иога");
  });
});

describe("rankByMatch", () => {
  it('surfaces "Carlos Paião" above alphabetically-earlier weak matches', () => {
    const items = [
      "Agrupamento Escolas D. Carlos I",
      "Banda Qualquer",
      "Carlos Paião",
    ];
    const ranked = rankByMatch(items, "carlos", (s) => s);
    expect(ranked[0]).toBe("Carlos Paião");
  });

  it("prefers the shorter name on equal score", () => {
    const ranked = rankByMatch(["Carlos Paião", "Carlos"], "carlos", (s) => s);
    expect(ranked[0]).toBe("Carlos");
  });

  it("returns the input untouched for a blank query", () => {
    const items = ["b", "a"];
    expect(rankByMatch(items, "  ", (s) => s)).toEqual(["b", "a"]);
  });
});
