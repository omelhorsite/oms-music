import { expect, test } from "bun:test";
import { InfiniteQueryObserver, QueryClient } from "@tanstack/react-query";
import type { PlaylistSong } from "@/domain/playlist";
import { currentSongOf, isPermutation, nextIndex, setQueue } from "@/player/queueOps";
import {
  beginCollectionPlay,
  completePlaylistSongs,
  loadPlaylistSongs,
  playlistSelection,
  sameCollection,
} from "../completePlaylist";

const rows = (n: number) => Array.from({ length: n }, (_, index) => {
  const id = index + 1;
  return { id, playlist_id: 7, song_id: id, song: { id } } as PlaylistSong;
});

for (const n of [99, 100, 101, 176, 1000]) {
  test(`play and shuffle resolve all ${n} songs without scrolling`, async () => {
    const client = new QueryClient();
    const items = rows(n);
    const reads: number[] = [];
    const query = new InfiniteQueryObserver(client, {
      queryKey: ["playlistSongs", 7],
      queryFn: async ({ pageParam }) => {
        reads.push(pageParam);
        return items.slice((pageParam - 1) * 100, pageParam * 100);
      },
      initialPageParam: 1,
      getNextPageParam: (last, _, page) => last.length === 100 ? page + 1 : undefined,
    });
    await query.refetch();
    const first = query.getCurrentResult();
    const songs = await loadPlaylistSongs(7, first, () => query.fetchNextPage({ cancelRefetch: false }), beginCollectionPlay());
    expect(reads.length).toBe(Math.floor(n / 100) + 1);
    expect(songs).toHaveLength(n);
    expect(currentSongOf(setQueue(songs, false, n - 1))?.id).toBe(n);
    if (n > 100) expect(nextIndex(setQueue(songs, false, 99), "none")?.index).toBe(100);
    expect(isPermutation(setQueue(songs, true).queueOrder, n)).toBe(true);
    client.clear();
  });
}

const first = { data: { pages: [rows(100)], pageParams: [1] }, hasNextPage: true };
test("incomplete or unsynchronised pages are never a replacement for an offline playlist", () => {
  expect(completePlaylistSongs(first.data, 7, true)).toBeNull();
  const last = rows(176).slice(100);
  const pages = [first.data.pages[0], last];
  expect(completePlaylistSongs({ pages, pageParams: [1, 3] }, 7, true)).toBeNull();
  expect(completePlaylistSongs({ pages, pageParams: [1, 2] }, 7, true)).toHaveLength(176);
  last[0].id = -101;
  expect(completePlaylistSongs({ pages, pageParams: [1, 2] }, 7, true)).toBeNull();
  expect(completePlaylistSongs({ pages, pageParams: [1, 2] }, 7)).toHaveLength(176);
});

test("abandon a slow request after a second play or a failed page", async () => {
  await expect(loadPlaylistSongs(7, first, async () => {
    beginCollectionPlay();
    return { data: { pages: [rows(100), []], pageParams: [1, 2] }, hasNextPage: false };
  }, beginCollectionPlay())).rejects.toThrow("Incomplete playlist");
  await expect(loadPlaylistSongs(7, first, async () => first, beginCollectionPlay())).rejects.toThrow("stalled");
  await expect(loadPlaylistSongs(7, first, async () => { throw new Error("offline"); }, beginCollectionPlay())).rejects.toThrow("offline");
});

test("only an explicit origin can resume, even when two playlists share the same song", () => {
  const origin = { kind: "playlist", key: "1" } as const;
  expect(sameCollection(origin, { ...origin })).toBe(true);
  expect(sameCollection(origin, { ...origin, key: "2" })).toBe(false);
  expect(sameCollection(origin, { ...origin, kind: "album" })).toBe(false);
  expect(sameCollection(origin, null)).toBe(false);
  expect(sameCollection(null, null)).toBe(false);
});

test("download-only spans pages and tracks a row when an earlier download finishes", () => {
  const songs = rows(176).map((row) => row.song);
  const selection = playlistSelection(songs, (s) => [1, 100, 101, 176].includes(s.id), songs[99], 0);
  expect(selection?.list.map((song) => song.id)).toEqual([1, 100, 101, 176]);
  expect(selection?.index).toBe(1);
  expect(playlistSelection(songs, (s) => s.id !== 100, songs[99], 0)).toBeNull();
});

test("leaving the playlist while a page is in flight does not cut short the active queue", async () => {
  const client = new QueryClient();
  const items = rows(276);
  let release = () => {};
  const wait = new Promise<void>((resolve) => { release = resolve; });
  const query = new InfiniteQueryObserver(client, {
    queryKey: ["playlistSongs", 7],
    queryFn: async ({ pageParam }) => {
      if (pageParam === 2) await wait;
      return items.slice((pageParam - 1) * 100, pageParam * 100);
    },
    initialPageParam: 1,
    getNextPageParam: (last, _, page) => last.length === 100 ? page + 1 : undefined,
  });
  const leaveScreen = query.subscribe(() => {});
  await query.refetch();
  const pending = loadPlaylistSongs(
    7,
    query.getCurrentResult(),
    () => query.fetchNextPage({ cancelRefetch: false, throwOnError: true }),
    beginCollectionPlay(),
  );
  leaveScreen();
  release();
  expect(await pending).toHaveLength(276);
  client.clear();
});
