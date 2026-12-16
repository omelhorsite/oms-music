import type { VizLyricLine } from "./protocol";
import { WORD_LEAD_S } from "./lib/scene";

/** Latest start wins, even after a seek or when two performers overlap. */
export function lyricIndex(lines: VizLyricLine[], time: number) {
  let lo = 0, hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].t <= time) lo = mid + 1;
    else hi = mid;
  }
  const line = lines[lo - 1];
  if (!line || !line.text.trim()) return -1;
  const next = lines[lo];
  const until = next && next.t - line.end <= 1.4 ? next.t : line.end + .3;
  return time <= until ? lo - 1 : -1;
}

export type Cue = { text: string; start: number; end: number };

/** Never substitute the speech model's transcription for the displayed lyric.
 * Punctuation, combining characters and joining scripts belong to the line. */
export function lyricCues(line: VizLyricLine): Cue[] {
  const tokens = line.text.trim().split(/\s+/u);
  const words = line.words;
  if (line.whole || !words || words.length !== tokens.length ||
      words.some(([a, b], i) => !Number.isFinite(a) || !Number.isFinite(b) ||
        b < a || a > line.end || b < line.t || (i > 0 && a < words[i - 1][0]))) {
    return [{ text: line.text.trim(), start: line.t, end: line.end }];
  }
  return tokens.map((text, i) => ({
    text, start: Math.max(line.t, words[i][0] - WORD_LEAD_S),
    end: Math.min(line.end, Math.max(words[i][1], words[i][0] + .05)),
  }));
}

export function activeCue(cues: Cue[], time: number) {
  let i = -1;
  while (i + 1 < cues.length && cues[i + 1].start <= time) i++;
  return i;
}

/** Measure in the actual font and viewport before painting. */
export function fitSize(min: number, max: number, fits: (size: number) => boolean) {
  if (fits(max)) return max;
  let lo = min, hi = max - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(mid)) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

// The dark backing extends two blur radii past the text, including on white scenes.
// Keep the artwork palette for light effects outside the glyphs.
export const lyricColors = {
  waiting: "#c3c5d5", sung: "#ffffff", focus: "#ffe675",
  mint: "#93ffcf", lavender: "#e1caff", ice: "#94edff",
};
