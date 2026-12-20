import { describe, expect, test } from "bun:test";
import {
  activeIndex,
  formatStamp,
  fromText,
  linesFromLyrics,
  outOfOrder,
  parseStamp,
  serialize,
  shiftLines,
  stampLine,
  toText,
} from "../lrcEdit";

describe("lrcEdit", () => {
  test("reads LRC, drops tags, fans out repeated stamps", () => {
    const lines = linesFromLyrics("[ar:Someone]\n[00:12.50] Second\n[00:01.00][00:20.00] Hook\n", null);
    expect(lines.map((l) => [l.time, l.text])).toEqual([
      [1, "Hook"],
      [12.5, "Second"],
      [20, "Hook"],
    ]);
  });

  test("reads plain text without times", () => {
    const lines = linesFromLyrics(null, "One\nTwo\n\n\nThree");
    expect(lines.map((l) => l.text)).toEqual(["One", "Two", "", "Three"]);
    expect(lines.every((l) => l.time == null)).toBe(true);
  });

  test("serializes timed lines as LRC and plain text", () => {
    const lines = linesFromLyrics("[00:02.00] B\n[00:01.00] A", null);
    expect(serialize(lines)).toEqual({ synced: "[00:01.00] A\n[00:02.00] B", plain: "A\nB", missing: 0 });
  });

  test("counts missing times and saves plain when there are none", () => {
    const plain = linesFromLyrics(null, "A\nB");
    expect(serialize(plain)).toEqual({ synced: null, plain: "A\nB", missing: 0 });
    const half = stampLine(plain, 0, 3.333);
    expect(serialize(half).missing).toBe(1);
    expect(serialize(half).synced).toBe("[00:03.33] A");
  });

  test("stamps, shifts and finds the playing line", () => {
    let lines = linesFromLyrics(null, "A\nB\nC");
    lines = stampLine(lines, 0, 1);
    lines = stampLine(lines, 1, 5);
    lines = stampLine(lines, 2, 9);
    expect(activeIndex(lines, 0.5)).toBe(-1);
    expect(activeIndex(lines, 5)).toBe(1);
    const shifted = shiftLines(lines, -2);
    expect(shifted.map((l) => l.time)).toEqual([0, 3, 7]);
    const one = shiftLines(lines, 0.1, new Set([lines[1].key]));
    expect(one.map((l) => l.time)).toEqual([1, 5.1, 9]);
  });

  test("flags lines out of order", () => {
    const lines = stampLine(stampLine(linesFromLyrics(null, "A\nB"), 0, 10), 1, 4);
    expect(outOfOrder(lines).has(lines[1].key)).toBe(true);
  });

  test("stamps format and parse", () => {
    expect(formatStamp(83.456)).toBe("01:23.46");
    expect(parseStamp("1:23.4")).toBe(83.4);
    expect(parseStamp("83,5")).toBe(83.5);
    expect(parseStamp("abc")).toBeNull();
  });

  test("text mode round-trips and keeps keys of unchanged lines", () => {
    const lines = linesFromLyrics("[00:01.00] A\n[00:02.00] B", null);
    const back = fromText(toText(lines).replace("B", "B!"), lines);
    expect(back[0].key).toBe(lines[0].key);
    expect(back[1].key).not.toBe(lines[1].key);
    expect(back.map((l) => [l.time, l.text])).toEqual([
      [1, "A"],
      [2, "B!"],
    ]);
  });
});
