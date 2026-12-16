import { describe, expect, it } from "bun:test";
import { lineProgress, lyricSeekPosition } from "../lineProgress";
import type { LyricsWordLine } from "@/domain/lyrics";

const words: LyricsWordLine["w"] = [[2, 3, "Cedo"], [4, 5, "aqui"]];

describe("entrada da letra", () => {
  it("deixa dois segundos para ouvir a entrada sem recuar antes da faixa", () => {
    expect(lyricSeekPosition(6.125, false)).toBe(4.125);
    expect(lyricSeekPosition(1.25, false)).toBe(0);
    expect(lyricSeekPosition(0, false)).toBe(0);
  });

  it("o ensaio e o toque prolongado mantêm a marca exata", () => {
    expect(lyricSeekPosition(6.125, true)).toBe(6.125);
  });
});

describe("realce da voz", () => {
  it("avança na palavra, espera durante silêncios e suporta recuar", () => {
    const { text, visibleAt } = lineProgress(words, false);
    const read = (at: number) => text.slice(0, visibleAt(at));
    expect(read(1.9)).toBe("");
    expect(read(2.25)).toBe("Ce");
    expect(read(3.9)).toBe("Cedo");
    expect(read(4)).toBe("Cedo a");
    expect(read(5)).toBe("Cedo aqui");
    expect(read(2)).toBe("C");
  });

  it("com movimento reduzido destaca a palavra inteira de uma vez", () => {
    const { text, visibleAt } = lineProgress(words, true);
    expect(text.slice(0, visibleAt(2))).toBe("Cedo");
    expect(text.slice(0, visibleAt(4))).toBe(text);
  });

  it("mantém juntos os acentos combinados e emoji compostos", () => {
    const { text, visibleAt } = lineProgress([[0, 1, "e\u0301👨‍👧‍👦"]], false);
    expect(text.slice(0, visibleAt(0))).toBe("e\u0301");
    expect(text.slice(0, visibleAt(0.5))).toBe(text);
  });

  it("não deixa o fim de uma palavra atrasar a seguinte", () => {
    const { text, visibleAt } = lineProgress([[1, 5, "Cedo"], [2, 2, "já"]], false);
    expect(text.slice(0, visibleAt(2))).toBe("Cedo já");
  });
});

it("não parte uma palavra ligada nem acende palavras antes da anterior", () => {
  const { text, visibleAt } = lineProgress([[3, 5, "مرحبا"], [2, 4, "aqui"]], false);
  expect(visibleAt(2.5)).toBe(0);
  expect(text.slice(0, visibleAt(3)).startsWith("مرحبا")).toBe(true);
  expect(lineProgress([[1, 3, "مرحبا"]], false).visibleAt(1)).toBe("مرحبا".length);
});
