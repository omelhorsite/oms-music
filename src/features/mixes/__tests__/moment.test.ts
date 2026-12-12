import { expect, test } from "bun:test";
import { momentMix, momentSummary } from "@/api/queries/mixesMoment";
import type { Song, SongArtistEntry } from "@/domain/song";
import { makeSong } from "@/player/__tests__/fakes";

const owner = "user-1";
const track = (id: number, artist = id, tags: string[] = []) => makeSong(id, {
  artists: [{ artist_id: artist, role: "primary" } as SongArtistEntry], tags,
});
// Use the local clock in every test runner, including half-hour time zones.
const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 15);
const play = (song: Song, day: number, hour: number) => ({ song, last_played_at: at(day, hour).toISOString() });
const now = at(12, 9); // Saturday
const ids = (songs: Song[]) => songs.map((s) => Number(s.id));

test("local hour changes the first pick and wraps through midnight", () => {
  const history = [play(track(1), 5, 23), play(track(2), 5, 9)];
  expect(momentMix(owner, now, history, [], []).songs[0].id).toBe(2);
  expect(momentMix(owner, at(12, 0), history, [], []).songs[0].id).toBe(1);
});

test("same weekday beats yesterday at the same hour, but recency eventually wins", () => {
  const history = [play(track(1), 11, 9), play(track(2), 5, 9)];
  expect(momentMix(owner, now, history, [], []).songs[0].id).toBe(2);
  expect(momentMix(owner, now, [history[0], play(track(2), 5 - 70, 9)], [], []).songs[0].id).toBe(1);
});

test("monthly plays break ties and avoid replaying the track that just finished", () => {
  const top = [{ song: track(1), play_count: 2 }, { song: track(2), play_count: 12 }];
  expect(momentMix(owner, now, [], top, []).songs[0].id).toBe(2);
  const recent = [play(track(2), 12, 9), play(track(1), 5, 9)];
  expect(momentMix(owner, now, recent, top, []).songs[0].id).toBe(1);
});

test("discovery slots prefer music sharing an artist or genre and avoid consecutive artists", () => {
  const history = Array.from({ length: 10 }, (_, i) => play(track(i + 1, i + 1, ["jazz"]), 5, 9));
  const candidates = [track(100, 100, ["rock"]), track(101, 101, ["jazz"]), track(102, 1)];
  const mix = momentMix(owner, now, history, [], candidates);
  expect(ids([mix.songs[3], mix.songs[7]]).sort()).toEqual([101, 102]);
  for (let i = 1; i < mix.songs.length; i++) {
    expect(mix.songs[i - 1].artists[0].artist_id === mix.songs[i].artists[0].artist_id).toBe(false);
  }
});

test("each account gets only its playable tracks, without duplicate ids or recordings", () => {
  const other = makeSong(2, { user_id: "other" });
  const a = makeSong(1, { isrc: "PT-A" });
  const b = makeSong(3, { isrc: "PT-A" });
  const noAudio = makeSong(4, { audio_media_id: null, compressed_audio_media_id: null });
  const recent = [play(other, 5, 9), play(a, 5, 9)];
  const top = [{ song: other, play_count: 31 }, { song: a, play_count: 2 }];
  const library = [a, b, other, noAudio, makeSong(5, { jam_song: true })];
  expect(ids(momentMix(owner, now, recent, top, library).songs)).toEqual([1]);
  expect(ids(momentMix("other", now, recent, top, library).songs)).toEqual([2]);
  expect(ids(library)).toEqual([1, 3, 2, 4, 5]);
});

test("a cold start or invalid dates give a bounded library mix without a history claim", () => {
  const songs = Array.from({ length: 110 }, (_, i) => makeSong(i + 1));
  const mix = momentMix(owner, now, [{ song: songs[0], last_played_at: "invalid" }], [], songs);
  expect(mix.description_key).toBe("forThisHourStarter");
  expect(mix.slug).toBe(momentSummary.slug);
  expect(mix.songs.length).toBe(24);
  expect(momentMix(owner, now, [], [], []).songs).toEqual([]);
});
