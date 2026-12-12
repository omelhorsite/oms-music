import { expect, test } from "bun:test";
import type { PlaylistSong } from "../playlist";
import { withSongAppended, withoutPlaylistRow } from "../playlistPages";
import type { Song } from "../song";

const song = (id: number) => ({ id, title: `s${id}` }) as Song;
const row = (id: number) => ({ id, playlist_id: 9, song_id: id, position: id - 1, song: song(id) }) as PlaylistSong;
const data = (...pages: PlaylistSong[][]) => ({ pages, pageParams: pages.map((_, i) => i + 1) });
const rows = (n: number) => Array.from({ length: n }, (_, i) => row(i + 1));

test("an optimistic song joins the end without persisting an unconfirmed row", () => {
  const cached = data(rows(2));
  const next = withSongAppended(cached, 9, song(3));
  expect(next.pages[0].map((r) => Number(r.song_id))).toEqual([1, 2, 3]);
  expect(next.pages[0][2].id).toBeLessThan(0);
  expect(cached.pages[0]).toHaveLength(2);
  const confirmed = withSongAppended(cached, 9, song(3), row(3));
  expect(confirmed.pages[0][2]).toEqual(row(3));
  expect(withSongAppended(confirmed, 9, song(3))).toBe(confirmed);
});

test("do not insert twice or mistake a first page for the end", () => {
  const one = data([row(1)]);
  expect(withSongAppended(one, 9, song(1))).toBe(one);
  const full = data(rows(100));
  expect(withSongAppended(full, 9, song(500))).toBe(full);
  expect(withSongAppended(full, 9, song(500), row(500))).toBe(full);
  expect(withoutPlaylistRow(full, 50)).toBe(full);
});

test("a known end stays complete at 200 tracks and the next addition goes after it", () => {
  const cached = data(rows(100), rows(199).slice(100));
  const full = withSongAppended(cached, 9, song(200));
  expect(full.pageParams).toEqual([1, 2, 3]);
  expect(full.pages.map((p) => p.length)).toEqual([100, 100, 0]);
  const next = withSongAppended(full, 9, song(201));
  expect(next.pages[2][0].song_id).toBe(201);
  expect(next.pages[2][0].position).toBe(200);
});

test("the order from the server survives two responses arriving in reverse order", () => {
  const first = withSongAppended(data(rows(99)), 9, song(101), row(101));
  const second = withSongAppended(first, 9, song(100), row(100));
  expect(second.pages.flat()).toEqual(rows(101));
  expect(second.pages.map((p) => p.length)).toEqual([100, 1]);
});

test("removing a row from the first page preserves a complete, playable list", () => {
  const next = withoutPlaylistRow(data(rows(100), [row(101)]), 20);
  expect(next.pages.map((p) => p.length)).toEqual([100, 0]);
  expect(next.pages[0].at(-1)?.id).toBe(101);
  expect(withoutPlaylistRow(next, 3).pages.map((p) => p.length)).toEqual([99]);
});
