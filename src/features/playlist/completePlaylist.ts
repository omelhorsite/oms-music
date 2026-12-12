import type { InfiniteData } from "@tanstack/react-query";
import type { PlaylistId } from "@/domain/ids";
import type { QueueContext } from "@/domain/playback";
import type { PlaylistSong } from "@/domain/playlist";
import { PLAYLIST_SONGS_PAGE_SIZE as SIZE } from "@/domain/playlistPages";
import type { Song } from "@/domain/song";

type Pages = InfiniteData<PlaylistSong[]>;

/** Só uma página curta prova o fim. Para 100 músicas a segunda vem vazia.
 * A primeira página de uma pré-carga nunca deve substituir 176 referências.
 * As linhas locais (ids negativos) são válidas para ouvir, nunca para sincronizar. */
export const completePlaylistSongs = (
  data: Pages,
  playlistId: number,
  networkOnly = false,
): Song[] | null => {
  const { pages, pageParams } = data;
  if (!pages.length || pages.length !== pageParams.length) return null;
  const ids = new Set<number>();
  const songs: Song[] = [];
  for (const [index, page] of pages.entries()) {
    if (pageParams[index] !== index + 1) return null;
    if (index === pages.length - 1 ? page.length >= SIZE : page.length !== SIZE) return null;
    for (const row of page) {
      if (row.playlist_id !== playlistId || !row.song || ids.has(row.id)) return null;
      if (networkOnly && row.id <= 0) return null;
      ids.add(row.id);
      songs.push(row.song);
    }
  }
  return songs;
};

interface PageResult {
  data?: Pages;
  hasNextPage: boolean;
}

/** Partilha a cache e o pedido em curso da lista virtualizada. Um refetch
 * concorrente pode devolver as mesmas páginas uma vez. Nunca repetir em ciclo. */
export const loadPlaylistSongs = async (
  id: PlaylistId,
  initial: PageResult,
  fetchNext: () => Promise<PageResult>,
  isCurrent: () => boolean,
): Promise<Song[]> => {
  let result = initial;
  let previousCount = 0;
  let stalled = false;
  const seen = new Set<number>();
  while (result.hasNextPage) {
    const pages = result.data?.pages;
    if (!pages?.length || !isCurrent()) throw new Error("Playlist changed");
    const page = pages[pages.length - 1];
    if (pages.length <= previousCount) {
      if (stalled) throw new Error("Playlist pagination stalled");
      stalled = true;
    } else {
      const first = page[0];
      if (!first || first.playlist_id !== id || seen.has(first.id)) throw new Error("Invalid playlist page");
      seen.add(first.id);
      stalled = false;
    }
    previousCount = pages.length;
    result = await fetchNext();
  }
  const songs = result.data && completePlaylistSongs(result.data, id);
  if (!songs || !isCurrent()) throw new Error("Incomplete playlist");
  return songs;
};

/** Status can change while paging. Resolve the pressed song again against
 * the final filtered list so a new download cannot shift the tap. */
export const playlistSelection = (
  songs: Song[],
  downloaded: ((song: Song) => boolean) | null,
  selected?: Song,
  index = 0,
): { list: Song[]; index: number } | null => {
  const list = downloaded ? songs.filter(downloaded) : songs;
  if (!list.length) return null;
  if (selected && list[index]?.id !== selected.id) {
    index = list.findIndex((s) => s.id === selected.id);
    if (index < 0) return null;
  }
  return { list, index };
};

export const sameCollection = (a: QueueContext | null, b: QueueContext | null): boolean =>
  !!a && !!b && a.kind === b.kind && a.key === b.key;

// Mais do que um ecrã pode estar montado enquanto chegam páginas.
let playIntent = 0;
export const beginCollectionPlay = (): (() => boolean) => {
  const intent = ++playIntent;
  return () => intent === playIntent;
};
