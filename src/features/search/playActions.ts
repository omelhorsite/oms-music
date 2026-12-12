/**
 * Ouvir a partir da pesquisa: UMA acção para os três sítios (linha de
 * resultado, botão do melhor resultado, sugestão), em vez de três regras
 * diferentes (auditoria 05).
 *
 * - Tocar numa música preserva as faixas seguintes da fila local. Antes a linha
 *   levava os 20 resultados, incluindo os que a vista "Tudo" nem mostra,
 *   enquanto a sugestão e o melhor resultado levavam só uma.
 * - Quem quer a lista tem uma acção explícita ("Tocar resultados").
 * - Quem quer juntar sem perder a fila tem "Tocar a seguir".
 * - Numa Jam de outro anfitrião que aceita propostas, tocar é PROPOR: a fila
 *   local nem se toca (antes o `setQueue` substituía-a primeiro e só depois o
 *   interceptor da Jam consumia o toque, ficando uma fila de resultados que
 *   ninguém tinha pedido). Respeita sempre as permissões do anfitrião: sem
 *   propostas abertas não há proposta; tocar então é sair da Jam, como em
 *   todo o lado (FR-115), e o aviso é o do gestor da Jam.
 *
 * As funções são puras sobre `SearchPlayDeps` para se testarem sem React nem
 * motor; `playback.ts` liga-as ao transporte, à Jam e ao haptics.
 */
import type { SongId } from "@/domain/ids";
import type { Song } from "@/domain/song";

export interface SearchPlayDeps {
  /** Seguimos uma Jam que aceita propostas de todos. */
  canPropose: boolean;
  setQueue(songs: Song[], startIndex: number, opts: { shuffle: boolean }): void;
  playNext(song: Song): void;
  /** Só para uma fila local normal. Os comandos remotos são assíncronos. */
  localQueue?: { index: number; current: SongId; next: SongId; jump(index: number): void };
  propose(songId: SongId): void;
}

/** O que aconteceu, para os testes e para quem quiser dar retorno. */
export type SearchPlayOutcome = "played" | "proposed" | "queued" | "blocked";

/** Tocar uma música (linha, melhor resultado, sugestão). */
export const playSearchSong = (song: Song, deps: SearchPlayDeps): SearchPlayOutcome => {
  if (deps.canPropose) {
    deps.propose(song.id);
    return "proposed";
  }
  const queue = deps.localQueue;
  if (queue) {
    if (queue.current === song.id) {
      queue.jump(queue.index);
    } else {
      if (queue.next !== song.id) deps.playNext(song);
      queue.jump(queue.index + 1);
    }
  } else {
    deps.setQueue([song], 0, { shuffle: false });
  }
  return "played";
};

/**
 * "Tocar resultados": a lista inteira que a vista mostra, da primeira.
 * Numa Jam que aceita propostas não há lista para tocar (seriam 20 propostas
 * de uma vez): fica bloqueado e a vista nem oferece o botão.
 */
export const playSearchResults = (songs: Song[], deps: SearchPlayDeps): SearchPlayOutcome => {
  if (songs.length === 0 || deps.canPropose) return "blocked";
  deps.setQueue(songs, 0, { shuffle: false });
  return "played";
};

/** "Tocar a seguir": junta sem tocar nem perder a fila. Numa Jam propõe. */
export const queueSearchSong = (song: Song, deps: SearchPlayDeps): SearchPlayOutcome => {
  if (deps.canPropose) {
    deps.propose(song.id);
    return "proposed";
  }
  deps.playNext(song);
  return "queued";
};
