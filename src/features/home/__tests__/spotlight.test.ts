import { expect, test } from "bun:test";
import { spotlightAlbums } from "../spotlight";

const now = Date.parse("2026-12-10T12:00:00Z");
const recent = (album: string, days: number) => ({
  album, artist: "Ar", artwork_media_id: "cover", last_played_at: new Date(now - days * 86_400_000).toISOString(),
});
const row = { name: "Mar", artist: "Ar", artist_slug: null, artwork_media_id: "other" };

test("prioritises older listens from a week ago and shows each edition once", () => {
  const result = spotlightAlbums([recent("A", 6), recent("B", 7), recent("Mar", 12)], [row, { ...row, name: "C" }], now);
  expect(result.map(({ name, days }) => [name, days])).toEqual([["Mar", 12], ["B", 7], ["C", null]]);
});

test("incomplete or undated data never invents a listening interval", () => {
  expect(spotlightAlbums([{ ...recent("Mar", 8), last_played_at: "" }], [
    { ...row, name: null }, { ...row, artwork_media_id: null }, { ...row, artist: null },
  ], now)).toEqual([]);
});
