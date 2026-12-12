/** Pure edits of the loaded pages of a playlist (optimistic add). */
import type { InfiniteData } from "@tanstack/react-query";
import type { PlaylistId } from "./ids";
import type { PlaylistSong } from "./playlist";
import type { Song } from "./song";

export const PLAYLIST_SONGS_PAGE_SIZE = 100;

type Pages = InfiniteData<PlaylistSong[]>;

/** Re-split only after an edit to a complete list. A short (possibly
 * empty) final page is how playback distinguishes the end from a prefix. */
const repaginate = (rows: PlaylistSong[]): Pages => {
  const pages = [];
  for (let i = 0; i <= rows.length; i += PLAYLIST_SONGS_PAGE_SIZE) {
    pages.push(rows.slice(i, i + PLAYLIST_SONGS_PAGE_SIZE));
  }
  return { pages, pageParams: pages.map((_, i) => i + 1) };
};

/** Append a visible pending row, or the real join returned by the POST.
 * A full page without a following page never proves we reached the end. */
export const withSongAppended = (
  data: Pages,
  playlistId: PlaylistId,
  song: Song,
  confirmed?: PlaylistSong,
): Pages => {
  const last = data.pages[data.pages.length - 1];
  if (!last || last.length >= PLAYLIST_SONGS_PAGE_SIZE) return data;
  if (data.pages.some((page) => page.some((row) => row.song_id === song.id))) return data;
  const previous = last.at(-1) ?? data.pages.at(-2)?.at(-1);
  if (confirmed && previous && confirmed.position < previous.position) {
    // Two network responses can arrive out of order. An unhidden song
    // on a following copy can also return to its original position.
    const rows = data.pages.flat();
    rows.splice(rows.findIndex((r) => r.position > confirmed.position), 0, confirmed);
    return repaginate(rows);
  }
  const now = new Date().toISOString();
  const row: PlaylistSong = confirmed ?? {
    id: -Number(song.id),
    created_at: now,
    updated_at: now,
    playlist_id: playlistId,
    song_id: song.id,
    position: (previous?.position ?? -1) + 1,
    song,
  };
  const pages = [...data.pages.slice(0, -1), [...last, row]];
  if (last.length + 1 === PLAYLIST_SONGS_PAGE_SIZE) {
    return { pages: [...pages, []], pageParams: [...data.pageParams, pages.length + 1] };
  }
  return { ...data, pages };
};

export const withoutPlaylistRow = (data: Pages, joinRowId: number): Pages => {
  if (data.pages.at(-1)?.length === PLAYLIST_SONGS_PAGE_SIZE) return data;
  const rows = data.pages.flat();
  const index = rows.findIndex((row) => row.id === joinRowId);
  if (index < 0) return data;
  rows.splice(index, 1);
  return repaginate(rows);
};
