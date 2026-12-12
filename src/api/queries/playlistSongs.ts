/**
 * Playlist song hooks: infinite position-ordered pages of 100 (FR-48),
 * membership pre-check + add/remove by JOIN-ROW id (FR-49/50).
 *
 * Cast de fronteira via `unknown`: o `MusicPlaylistSong` do SDK e o fio e o
 * `PlaylistSong` do dominio marca `song_id` (SongId), o que o TypeScript nao
 * considera comparavel numa conversao directa.
 */
import { useMemo } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { collect } from "@omelhorsite/sdk";
import { oms } from "../oms";
import { keys } from "../queryKeys";
import { FULL_PAGE, WHOLE_LIST_LIMIT, guardedQueryFn } from "./common";
import { useAuthReady } from "@/auth/guard";
import { withOfflineFallback } from "@/contracts/offlineFallback";
import type { PlaylistId, SongId } from "@/domain/ids";
import type { PlaylistSong } from "@/domain/playlist";
import type { Song } from "@/domain/song";
import { PLAYLIST_SONGS_PAGE_SIZE, withSongAppended, withoutPlaylistRow } from "@/domain/playlistPages";
import { accountKey } from "@/lib/accountScope";

export { PLAYLIST_SONGS_PAGE_SIZE };

type AddSong = { playlistId: PlaylistId; songId: SongId; song?: Song };
const addKey = ["playlistSongs", "add"] as const;
const usePendingAdds = () => useMutationState({
  filters: { mutationKey: addKey, status: "pending" },
  select: (mutation) => mutation.state.variables as AddSong,
});

/** One position-ordered page (FR-48: infinite pages of 100). The offline
 *  resolver reads exactly these two arguments. */
export const listPlaylistSongsPage = async (
  playlistId: PlaylistId,
  page: number,
): Promise<PlaylistSong[]> =>
  (await oms().music.playlists.songs.list({ playlistId, page, pageSize: PLAYLIST_SONGS_PAGE_SIZE }))
    .items as unknown as PlaylistSong[];

/** Membership pre-check for the AddToPlaylist dialog (FR-49): every row. */
export const listSongMemberships = async (songId: SongId): Promise<PlaylistSong[]> =>
  (await collect(
    await oms().music.playlists.songs.list({ songId, pageSize: FULL_PAGE, order: null }),
    WHOLE_LIST_LIMIT,
  )) as unknown as PlaylistSong[];

const listPlaylistSongsPageWithFallback = withOfflineFallback(
  listPlaylistSongsPage,
  "playlistSongs",
);

export const usePlaylistSongsInfinite = (playlistId: PlaylistId | null) => {
  const authReady = useAuthReady();
  const key =
    playlistId != null ? keys.playlistSongs(playlistId) : ["playlistSongs", "none"];
  // Project pending tracks only in the observer: a refetch cannot wipe a
  // second addition, and a crash cannot leave a fake row in the disk cache.
  const pending = usePendingAdds();
  const select = useMemo(() => (data: InfiniteData<PlaylistSong[]>) => {
    let visible = data;
    for (const add of pending) {
      if (add.playlistId === playlistId && add.song) {
        visible = withSongAppended(visible, playlistId, add.song);
      }
    }
    return visible;
  }, [pending, playlistId]);
  return useInfiniteQuery({
    select,
    queryKey: key,
    // O resolvedor offline lê as páginas em disco mesmo em modo de voo.
    networkMode: "always",
    queryFn: ({ pageParam }) =>
      guardedQueryFn(key, () =>
        listPlaylistSongsPageWithFallback(playlistId as PlaylistId, pageParam),
      )(),
    initialPageParam: 1,
    getNextPageParam: (lastPage, _all, lastPageParam) =>
      lastPage.length === PLAYLIST_SONGS_PAGE_SIZE ? lastPageParam + 1 : undefined,
    enabled: authReady && playlistId != null,
  });
};

/** Which playlists already contain the song (AddToPlaylist pre-check). */
export const useSongMemberships = (songId: SongId | null, enabled = true) => {
  const authReady = useAuthReady();
  const key = songId != null ? keys.songMembership(songId) : ["playlistSongs", "membership", "none"];
  const pending = usePendingAdds();
  return useQuery<PlaylistSong[]>({
    queryKey: key,
    select: (memberships) => {
      if (!pending.length) return memberships;
      const rows = [...memberships];
      for (const add of pending) {
        if (add.songId === songId && !rows.some((row) => row.playlist_id === add.playlistId)) {
          rows.push({ id: 0, playlist_id: add.playlistId, song_id: songId } as PlaylistSong);
        }
      }
      return rows;
    },
    queryFn: guardedQueryFn(key, () => listSongMemberships(songId as SongId)),
    enabled: authReady && enabled && songId != null,
  });
};

/** Commit the authoritative join immediately, even for an inactive playlist
 * whose later invalidation won't refetch until the user opens it. */
export const useAddPlaylistSong = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: addKey,
    mutationFn: ({ playlistId, songId }: AddSong) =>
      oms().music.playlists.songs.add(playlistId, songId) as unknown as Promise<PlaylistSong>,
    onMutate: () => accountKey("add"),
    onSuccess: (row, { playlistId, songId }, account) => {
      if (account !== accountKey("add") || row.playlist_id !== playlistId || row.song_id !== songId) return;
      const listKey = keys.playlistSongs(playlistId);
      const pages = qc.getQueryData<InfiniteData<PlaylistSong[]>>(listKey);
      if (pages && row.song) {
        const next = withSongAppended(pages, playlistId, row.song, row);
        if (next !== pages) qc.setQueryData(listKey, next);
      }
      qc.setQueryData<PlaylistSong[]>(keys.songMembership(songId), (old) =>
        old && [...old.filter((item) => item.playlist_id !== playlistId), row],
      );
    },
    onSettled: (_row, _error, { playlistId, songId }) => {
      void qc.invalidateQueries({ queryKey: keys.playlistSongs(playlistId) });
      void qc.invalidateQueries({ queryKey: keys.songMembership(songId) });
    },
  });
};

/**
 * Optimistic row removal (FR-50): drops the join row from the loaded pages,
 * rolls back on error. `joinRowId` is the JOIN-ROW id, not the song id.
 */
export const useRemovePlaylistSong = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ joinRowId }: { joinRowId: number; playlistId: PlaylistId; songId: SongId }) =>
      oms().music.playlists.songs.remove(joinRowId),
    onMutate: async ({ joinRowId, playlistId }) => {
      const key = keys.playlistSongs(playlistId);
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<InfiniteData<PlaylistSong[]>>(key);
      // Never shorten the last full page optimistically. Its length is the
      // cursor for the rest of the playlist, including during a play gesture.
      if (!previous) return;
      const next = withoutPlaylistRow(previous, joinRowId);
      if (next === previous) return;
      return { previous, written: qc.setQueryData(key, next) };
    },
    onSuccess: (_data, { songId, joinRowId }) => {
      qc.setQueryData<PlaylistSong[]>(keys.songMembership(songId), (old) =>
        old?.filter((item) => item.id !== joinRowId),
      );
    },
    onError: (_error, { playlistId }, context) => {
      if (context && qc.getQueryData(keys.playlistSongs(playlistId)) === context.written) {
        qc.setQueryData(keys.playlistSongs(playlistId), context.previous);
      }
    },
    onSettled: (_data, _error, { playlistId, songId }) => {
      void qc.invalidateQueries({ queryKey: keys.playlistSongs(playlistId) });
      void qc.invalidateQueries({ queryKey: keys.songMembership(songId) });
    },
  });
};
