/** One bounded, cancellable warm-up per confirmed session. */
import NetInfo from "@react-native-community/netinfo";
import { isOfflineNow } from "@/contracts/offlineFallback";
import { getRecentCollections } from "@/lib/recentCollections";
import { playerStore } from "@/player/store";
import { useSessionStore } from "@/auth/session";
import {
  prefetchArtwork,
  registerArtworkPrefetch,
  resetArtworkPrefetch,
  warmHomeArtwork,
} from "./artworkPrefetch";
import { listLikedIds } from "./queries/likedSongs";
import { listMixes } from "./queries/mixes";
import { listRecentAlbums, type RecentlyPlayedAlbum } from "./queries/playEvents";
import { listPlaylists, playlistsListKey } from "./queries/playlists";
import { listPlaylistSongsPage } from "./queries/playlistSongs";
import { listAlbumSongs } from "./queries/songs";
import { keys } from "./queryKeys";
import { queryClient } from "./queryClient";
import type { Playlist } from "@/domain/playlist";

/** Let the mounted screens' own queries land first. */
const START_DELAY_MS = 2_500;
/** Pause between prefetches: a sweep, not a burst. */
const STEP_GAP_MS = 150;
/** Matches features/home RECENT_ALBUMS_LIMIT so the key lines up. */
const RECENT_ALBUMS_LIMIT = 12;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const warmLibrary = async (active: () => boolean): Promise<void> => {
  const qc = queryClient;
  const steps: (() => Promise<unknown>)[] = [];

  // The backbone lists first: what the Library and Home read. Same keys as
  // the hooks (usePlaylists, useLikedIds, useMixes, useRecentAlbums,
  // useLibraryAlbums, useAllArtists).
  steps.push(() =>
    qc.prefetchQuery({
      queryKey: playlistsListKey(),
      queryFn: () => listPlaylists(),
    }),
  );
  steps.push(() =>
    qc.prefetchQuery({ queryKey: keys.liked.ids, queryFn: () => listLikedIds() }),
  );
  steps.push(() =>
    qc.prefetchQuery({ queryKey: keys.mixes.list, queryFn: () => listMixes() }),
  );
  steps.push(() =>
    qc.prefetchQuery({
      queryKey: keys.playEvents.recentAlbums(RECENT_ALBUMS_LIMIT),
      queryFn: () => listRecentAlbums(RECENT_ALBUMS_LIMIT),
    }),
  );
  for (const step of steps) {
    if (!active()) return;
    await step().catch(() => undefined);
    await sleep(STEP_GAP_MS);
  }

  if (!active()) return;
  const byId = new Map((qc.getQueryData<Playlist[]>(playlistsListKey()) ?? []).map((p) => [String(p.id), p]));
  const playlists = getRecentCollections()
    .filter((entry) => entry.kind === "playlist")
    .map((entry) => byId.get(entry.key))
    .filter((p): p is Playlist => !!p)
    .slice(0, 3);
  const recents =
    qc.getQueryData<RecentlyPlayedAlbum[]>(keys.playEvents.recentAlbums(RECENT_ALBUMS_LIMIT)) ??
    [];

  // Bitmaps go through artworkPrefetch, which re-keys them under the MEDIA ID
  // that ArtworkImage reads. The plain `Image.prefetch(urls)` that used to sit
  // here filed everything under the URL and therefore produced zero cache hits
  // (see the header of api/artworkPrefetch.ts). `warmHomeArtwork` also folds
  // in the mixes rail and the local quick grid, which this sweep never saw.
  prefetchArtwork(playlists.map((p) => p.artwork_media_id));
  prefetchArtwork(recents.map((a) => a.artwork_media_id));
  warmHomeArtwork();

  for (const playlist of playlists) {
    if (!active()) return;
    await qc
      .prefetchInfiniteQuery({
        queryKey: keys.playlistSongs(playlist.id),
        queryFn: ({ pageParam }) => listPlaylistSongsPage(playlist.id, pageParam as number),
        initialPageParam: 1,
      })
      .catch(() => undefined);
    await sleep(STEP_GAP_MS);
  }

  for (const album of recents.slice(0, 3)) {
    if (!active()) return;
    if (!album.album) continue;
    await qc
      .prefetchQuery({
        queryKey: keys.songs.byAlbum(album.album),
        queryFn: () => listAlbumSongs(album.album),
      })
      .catch(() => undefined);
    await sleep(STEP_GAP_MS);
  }
};

export const registerLibraryWarmup = (): void => {
  registerArtworkPrefetch();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let previous: string | null = null;
  let generation = 0;
  const maybeWarm = (): void => {
    const state = useSessionStore.getState();
    const id = state.status === "authed" && !state.offlineBoot && !state.verifying
      ? state.user?.id ?? state.session?.user_id ?? null : null;
    if (previous === id) return;
    previous = id;
    const run = ++generation;
    clearTimeout(timer);
    resetArtworkPrefetch();
    if (!id) return;
    const active = () => generation === run && !isOfflineNow() && !playerStore.getState().buffering;
    timer = setTimeout(() => {
      if (!active()) return;
      void NetInfo.fetch().then((net) => {
        if (!active() || !net.isConnected || net.type === "cellular" || net.details?.isConnectionExpensive) return;
        return warmLibrary(active);
      }).catch(() => undefined);
    }, START_DELAY_MS);
  };
  useSessionStore.subscribe(maybeWarm);
  maybeWarm();
};
