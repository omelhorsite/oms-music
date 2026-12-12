/**
 * A fila partida em «Já ouvidas», «Agora» e «A seguir» (auditoria
 * 2026-12-12, melhoria 04). Puro e testado: a vista só desenha.
 *
 * Tudo fala ÍNDICES VISÍVEIS (posições em `queueOrder`), como o quarteto de
 * queueOps e o transporte. A faixa activa é a do `queueIndex`, nunca "a
 * primeira com o mesmo id": numa fila A, B, A só uma das duas ocorrências de
 * A está a tocar, e é a do cursor.
 */
import type { Song } from "@/domain/song";

export interface QueueEntry {
  song: Song;
  /** Posição visível na fila inteira (o que o transporte entende). */
  visibleIndex: number;
}

export interface QueueSections {
  /** A ocorrência que está no cursor, ou null com a fila vazia. */
  current: QueueEntry | null;
  /** Antes do cursor, pela ordem em que tocaram. */
  history: Song[];
  /** Depois do cursor, pela ordem em que vão tocar. */
  upcoming: Song[];
  /** Índice visível da primeira entrada de `upcoming`. */
  upcomingStart: number;
  /** Tamanho da fila visível (inclui as três secções). */
  total: number;
}

/** O quarteto lido pela vista: `queue[queueOrder[i]]` é a posição visível i. */
export const visibleQueue = (queue: readonly Song[], queueOrder: readonly number[]): Song[] => {
  const out: Song[] = [];
  for (const backing of queueOrder) {
    const song = queue[backing];
    if (song != null) out.push(song);
  }
  return out;
};

export const splitQueue = (visible: readonly Song[], queueIndex: number): QueueSections => {
  const total = visible.length;
  if (total === 0) {
    return { current: null, history: [], upcoming: [], upcomingStart: 0, total: 0 };
  }
  const cursor = Math.min(Math.max(0, Math.floor(queueIndex)), total - 1);
  return {
    current: { song: visible[cursor]!, visibleIndex: cursor },
    history: visible.slice(0, cursor),
    upcoming: visible.slice(cursor + 1),
    upcomingStart: cursor + 1,
    total,
  };
};

/** Linha `i` da lista «A seguir» -> índice visível na fila. */
export const upcomingToVisible = (sections: QueueSections, i: number): number =>
  sections.upcomingStart + i;

/**
 * As últimas `limit` entradas de «Já ouvidas» (as mais próximas do agora),
 * com o índice visível de cada uma. Uma playlist de 500 faixas na 400.ª não
 * monta 400 linhas fora da lista virtualizada.
 */
export const recentHistory = (
  sections: QueueSections,
  limit: number,
): { entries: QueueEntry[]; hidden: number } => {
  const start = Math.max(0, sections.history.length - Math.max(0, limit));
  return {
    entries: sections.history.slice(start).map((song, i) => ({ song, visibleIndex: start + i })),
    hidden: start,
  };
};

const knownDuration = (seconds: number | null | undefined): seconds is number =>
  typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0;

/**
 * Segundos que faltam até ao fim da fila: o resto da faixa actual mais a
 * duração de cada uma das seguintes. Null quando falta a duração de alguma
 * (a melhoria pede o número só com os dados completos) ou quando uma
 * intervenção do DJ (sem duração de catálogo) está no meio.
 */
export const remainingSeconds = (
  sections: QueueSections,
  position: number,
  currentDuration: number,
): number | null => {
  if (!sections.current) return null;
  const ownDuration = knownDuration(currentDuration)
    ? currentDuration
    : sections.current.song.duration;
  if (!knownDuration(ownDuration)) return null;
  let total = Math.max(0, ownDuration - Math.max(0, position || 0));
  for (const song of sections.upcoming) {
    if (song.dj_clip || !knownDuration(song.duration)) return null;
    total += song.duration;
  }
  return total;
};

/** Segundos -> horas e minutos (arredondado ao minuto, mínimo 1 se houver resto). */
export const hoursMinutes = (seconds: number): { hours: number; minutes: number } => {
  const totalMinutes = seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : 0;
  return { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 };
};

/**
 * Remover e voltar a pôr: o que é preciso para «Desfazer» devolver a faixa ao
 * sítio exacto. O transporte não tem "inserir em i", por isso desfazer é
 * `addToQueue(song)` (entra no fim, índice visível = tamanho depois da
 * remoção) e `reorderQueue(fim, visibleIndex)`; as correcções do cursor em
 * reorderQueue repõem o `queueIndex` tanto para uma faixa já ouvida como para
 * uma seguinte.
 */
export interface RemovedEntry {
  song: Song;
  visibleIndex: number;
  /** Tamanho da fila visível logo a seguir à remoção. */
  lengthAfter: number;
}

export const removedEntry = (song: Song, visibleIndex: number, totalBefore: number): RemovedEntry => ({
  song,
  visibleIndex,
  lengthAfter: Math.max(0, totalBefore - 1),
});

/**
 * Os passos de desfazer, ou null se a fila mudou entretanto (outra remoção,
 * uma fila nova, outro aparelho): aí reinserir no índice guardado poria a
 * faixa no sítio errado, e é melhor não fazer nada.
 */
export const undoPlan = (
  removed: RemovedEntry,
  currentLength: number,
): { add: Song; from: number; to: number } | null => {
  if (currentLength !== removed.lengthAfter) return null;
  const from = removed.lengthAfter;
  const to = Math.min(removed.visibleIndex, from);
  return { add: removed.song, from, to };
};
