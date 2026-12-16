import type { LyricsWordLine } from "@/domain/lyrics";

/** Para ouvir a entrada de um verso, recua dois segundos. Os intervalos mantêm as marcas. */
export const lyricSeekPosition = (time: number, exact: boolean) => Math.max(0, time - (exact ? 0 : 2));

let segmenter: Intl.Segmenter | undefined;

function boundaries(word: string) {
  if (/[\u0600-\u08ff\u0900-\u0dff]/u.test(word)) return [word.length];
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    segmenter ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(segmenter.segment(word), ({ index, segment }) => index + segment.length);
  }
  // Sem segmentação no motor JS, conservar as sequências Unicode complexas inteiras.
  return /^[\u0020-\u00ff]+$/.test(word)
    ? Array.from({ length: word.length }, (_, i) => i + 1)
    : [word.length];
}

type Step = { at: number; end: number };

/** Marcas da voz, com avanço dentro de cada palavra e sem interpolar os silêncios. */
export function lineProgress(words: LyricsWordLine["w"], reduce: boolean) {
  const steps: Step[] = [];
  let text = "";
  words.forEach(([start, end, word], index) => {
    if (index > 0) text += " ";
    const duration = Math.max(0, Math.min(end, words[index + 1]?.[0] ?? end) - start);
    const ends = reduce ? [word.length] : boundaries(word);
    // Limita a frequência de atualizações em passagens rápidas.
    const count = Math.min(ends.length, Math.max(1, Math.floor(duration * 15)));
    for (let i = 0; i < count; i++) {
      steps.push({
        at: Math.max(steps.at(-1)?.at ?? 0, start + duration * i / count),
        end: text.length + ends[Math.ceil((i + 1) * ends.length / count) - 1],
      });
    }
    text += word;
  });
  const visibleAt = (seconds: number) => {
    let lo = 0;
    let hi = steps.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (steps[mid].at <= seconds) lo = mid + 1;
      else hi = mid;
    }
    return lo > 0 ? steps[lo - 1].end : 0;
  };
  return { text, visibleAt };
}
