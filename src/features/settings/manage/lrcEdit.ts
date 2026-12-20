/**
 * O modelo do editor de letras (puro, testado em bun): uma lista de linhas
 * com texto e um tempo opcional, que se lê de uma LRC ou de texto simples e
 * se escreve de volta. Tempos em segundos, os GUARDADOS (sem o acerto do
 * dono aplicado); o editor soma o acerto para comparar com o que se ouve.
 */

export interface EditLine {
  /** Chave estável para a lista (não muda quando se edita o texto). */
  key: string;
  time: number | null;
  text: string;
}

let seq = 0;
export const newKey = (): string => `l${Date.now().toString(36)}${(seq++).toString(36)}`;

const STAMP = /\[(\d+):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;

/** Linhas a partir da letra guardada: a LRC quando existe, senão o texto. */
export const linesFromLyrics = (synced: string | null, plain: string | null): EditLine[] => {
  if (synced && synced.trim()) {
    const out: EditLine[] = [];
    for (const raw of synced.split(/\r?\n/)) {
      const stamps = [...raw.matchAll(new RegExp(STAMP.source, "g"))];
      const text = raw.replace(new RegExp(STAMP.source, "g"), "").trim();
      if (stamps.length === 0) {
        // Etiquetas [ar:...] saem; uma linha sem tempo no meio fica sem tempo.
        if (/^\[[a-z]+:.*\]$/i.test(raw.trim()) || !text) continue;
        out.push({ key: newKey(), time: null, text });
        continue;
      }
      for (const m of stamps) {
        const seconds = parseInt(m[1], 10) * 60 + parseFloat(m[2].replace(":", "."));
        out.push({ key: newKey(), time: round2(seconds), text });
      }
    }
    return out
      .map((line, index) => ({ line, index }))
      .sort((a, b) => (a.line.time ?? Infinity) - (b.line.time ?? Infinity) || a.index - b.index)
      .map(({ line }) => line);
  }
  return (plain ?? "")
    .split(/\r?\n/)
    .map((text) => text.trim())
    .filter((text, i, all) => text !== "" || (i > 0 && all[i - 1] !== ""))
    .map((text) => ({ key: newKey(), time: null, text }));
};

export const round2 = (n: number): number => Math.round(n * 100) / 100;

export const formatStamp = (seconds: number): string => {
  const t = Math.max(0, seconds);
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, "0")}:${s.toFixed(2).padStart(5, "0")}`;
};

/** "1:02.5", "62.5", "01:02.50" -> segundos; null se não se percebe. */
export const parseStamp = (raw: string): number | null => {
  const v = raw.trim().replace(",", ".");
  if (!v) return null;
  const m = /^(\d+):(\d{1,2}(?:\.\d+)?)$/.exec(v);
  if (m) return round2(parseInt(m[1], 10) * 60 + parseFloat(m[2]));
  if (/^\d+(\.\d+)?$/.test(v)) return round2(parseFloat(v));
  return null;
};

export interface Serialized {
  synced: string | null;
  plain: string | null;
}

/**
 * De volta ao que o servidor guarda. Com todas as linhas de texto com tempo
 * sai uma LRC (e o texto); sem nenhum tempo, só texto. Com alguns tempos em
 * falta não se pode guardar uma LRC: `missing` diz quantas faltam.
 */
export const serialize = (lines: readonly EditLine[]): Serialized & { missing: number } => {
  const content = lines.filter((l) => l.text.trim() !== "" || l.time != null);
  const timed = content.filter((l) => l.time != null);
  const plain = content.map((l) => l.text.trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim() || null;
  if (timed.length === 0) return { synced: null, plain, missing: 0 };
  const missing = content.filter((l) => l.time == null && l.text.trim() !== "").length;
  const synced = content
    .filter((l) => l.time != null)
    .slice()
    .sort((a, b) => (a.time as number) - (b.time as number))
    .map((l) => `[${formatStamp(l.time as number)}] ${l.text.trim()}`.trimEnd())
    .join("\n");
  return { synced, plain, missing };
};

export const sameContent = (a: readonly EditLine[], b: readonly EditLine[]): boolean => {
  const sa = serialize(a);
  const sb = serialize(b);
  return sa.synced === sb.synced && sa.plain === sb.plain;
};

/** Desloca um conjunto de linhas (ou todas) por `delta` segundos. */
export const shiftLines = (lines: readonly EditLine[], delta: number, keys?: ReadonlySet<string>): EditLine[] =>
  lines.map((l) =>
    l.time != null && (!keys || keys.has(l.key)) ? { ...l, time: round2(Math.max(0, l.time + delta)) } : l,
  );

/** Marca o tempo de uma linha. */
export const stampLine = (lines: readonly EditLine[], index: number, time: number): EditLine[] =>
  lines.map((l, i) => (i === index ? { ...l, time: round2(Math.max(0, time)) } : l));

/** A linha que se está a ouvir: a última com tempo <= posição. */
export const activeIndex = (lines: readonly EditLine[], position: number): number => {
  let found = -1;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].time;
    if (t != null && t <= position + 0.001) found = i;
  }
  return found;
};

/** Linhas fora de ordem (um tempo menor que o da linha de cima). */
export const outOfOrder = (lines: readonly EditLine[]): Set<string> => {
  const bad = new Set<string>();
  let last = -Infinity;
  for (const l of lines) {
    if (l.time == null) continue;
    if (l.time + 0.001 < last) bad.add(l.key);
    last = Math.max(last, l.time);
  }
  return bad;
};

/** O texto todo numa caixa: uma linha por linha, "[mm:ss.xx] " à frente. */
export const toText = (lines: readonly EditLine[]): string =>
  lines.map((l) => (l.time != null ? `[${formatStamp(l.time)}] ${l.text}` : l.text)).join("\n");

/** E de volta, mantendo as chaves das linhas que não mudaram. */
export const fromText = (text: string, previous: readonly EditLine[]): EditLine[] => {
  const parsed = text.split(/\r?\n/).map((raw) => {
    const m = /^\s*\[(\d+):(\d{1,2}(?:[.:]\d{1,3})?)\]\s?(.*)$/.exec(raw);
    if (m) {
      return { time: round2(parseInt(m[1], 10) * 60 + parseFloat(m[2].replace(":", "."))), text: m[3].trim() };
    }
    return { time: null as number | null, text: raw.trim() };
  });
  return parsed.map((p, i) => {
    const prev = previous[i];
    return { key: prev && prev.text === p.text ? prev.key : newKey(), time: p.time, text: p.text };
  });
};
