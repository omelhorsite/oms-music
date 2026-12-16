import { describe, expect, it } from "bun:test";
import { activeCue, fitSize, lyricColors, lyricCues, lyricIndex } from "../lyricLayout";
import type { VizLyricLine } from "../protocol";

describe("visualizer lyrics", () => {
  const verse: VizLyricLine = {
    t: 1, end: 4, text: "Amanhã, aqui!",
    words: [[1, 2.8, "amanhã"], [3, 3.8, "aqui"]],
  };

  it("uses only the most recent line, even with overlapping or duplicate timestamps", () => {
    const lines = [verse, { ...verse, t: 2, end: 8 }, { ...verse, t: 2, end: 3 }];
    expect([0, 1, 2, 3.5, 1.5].map(t => lyricIndex(lines, t))).toEqual([-1, 0, 2, -1, 0]);
  });

  it("bridges short breaths but releases the background in an instrumental break", () => {
    expect(lyricIndex([verse, { ...verse, t: 5, end: 7 }], 4.9)).toBe(0);
    expect(lyricIndex([verse, { ...verse, t: 12, end: 15 }], 4.9)).toBe(-1);
    expect(lyricIndex([{ ...verse, text: "  " }], 2)).toBe(-1);
    expect(lyricIndex([], 2)).toBe(-1);
  });

  it("rewinds the active word and keeps punctuation from the published text", () => {
    const cues = lyricCues(verse);
    expect(cues.map(c => c.text)).toEqual(["Amanhã,", "aqui!"]);
    expect([1, 2.9, 3, 1.5].map(t => activeCue(cues, t))).toEqual([0, 0, 1, 0]);
  });

  it("does not simulate word timestamps over a translation or uncertain transcript", () => {
    const text = "غدًا هنا";
    for (const extra of [{ whole: true }, { words: undefined }, { words: verse.words!.slice(0, 1) },
      { words: [...verse.words!].reverse() }]) {
      expect(lyricCues({ ...verse, text, ...extra })).toEqual([{ text, start: 1, end: 4 }]);
    }
    expect(lyricCues({ ...verse, words: [[1, 1, "a"], [4, 4, "b"]] })).toHaveLength(2);
  });

  it("chooses the largest size that fits without shrinking below the paging threshold", () => {
    expect(fitSize(16, 88, px => px <= 39)).toBe(39);
    expect(fitSize(16, 88, () => false)).toBe(16);
    expect(fitSize(16, 88, () => true)).toBe(88);
  });

  it("keeps all foreground colors legible even with the backing reduced to 75% over white", () => {
    const luminance = (hex: string) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
      const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
      return sum + weight * (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    }, 0);
    for (const color of Object.values(lyricColors)) {
      expect((luminance(color) + .05) / (luminance("#44424a") + .05)).toBeGreaterThan(4.5);
    }
  });
});
