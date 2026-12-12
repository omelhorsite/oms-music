import type { Mix, MixSummary } from "@/domain/mixes";
import type { Song } from "@/domain/song";
import type { RecentlyPlayedSong, TopSongRow } from "./playEvents";

// This local slug never goes to the server's 24-hour mix catalogue. Reuse
// the clock artwork with no decade seed so the stamp is the localized title.
export const momentSummary: MixSummary = {
  slug: "local:for-this-hour", kind: "time_capsule", seed: null, artist: null, gradient: null,
  title: "For this hour", title_key: "forThisHour", title_params: {},
  description: "", description_key: "forThisHour", description_params: {},
};

const DAY = 86_400_000;
const weekend = (date: Date) => date.getDay() === 0 || date.getDay() === 6;

// Recent rows are grouped by song. Each supplies a single local listening
// time. The 30-day count measures frequency, not plays in that particular hour.
function timeWeight(played: Date, now: Date) {
  const age = now.getTime() - played.getTime();
  if (!Number.isFinite(age) || age < 0) return 0;
  const gap = Math.abs(now.getHours() - played.getHours() + (now.getMinutes() - played.getMinutes()) / 60);
  const hours = Math.min(gap, 24 - gap);
  const day = now.getDay() === played.getDay() ? 1.5 : weekend(now) === weekend(played) ? 1 : 0.6;
  return (0.25 + 4 * Math.max(0, 1 - hours / 4) * day) * Math.pow(0.5, age / (21 * DAY));
}

const artistOf = (song: Song) => (song.artists.find((a) => a.role === "primary") ?? song.artists[0])?.artist_id;

export function momentMix(
  owner: string,
  now: Date,
  recent: readonly RecentlyPlayedSong[],
  top: readonly TopSongRow[],
  library: readonly Song[],
): Mix {
  const songs = new Map<number, Song>();
  const weights = new Map<number, number>();
  const last = new Map<number, number>();
  const artistWeights = new Map<number, number>();
  const tagWeights = new Map<string, number>();

  function add(song: Song, weight: number) {
    if (song.user_id !== owner || song.jam_song || song.dj_clip ||
        !(song.audio_media_id || song.compressed_audio_media_id)) return;
    songs.set(song.id, song);
    if (weight > 0) weights.set(song.id, (weights.get(song.id) ?? 0) + weight);
  }
  for (const { song, last_played_at } of recent) {
    if (song.user_id !== owner) continue;
    const played = new Date(last_played_at);
    add(song, timeWeight(played, now));
    last.set(song.id, played.getTime());
  }
  for (const { song, play_count } of top) add(song, Math.min(4, Math.log2(1 + play_count) * 0.75));
  for (const song of library.slice(0, 100)) add(song, 0);

  for (const [id, weight] of weights) {
    const song = songs.get(id)!;
    const artist = artistOf(song);
    if (artist != null) artistWeights.set(artist, (artistWeights.get(artist) ?? 0) + weight);
    for (const tag of song.tags ?? []) tagWeights.set(tag, (tagWeights.get(tag) ?? 0) + weight);
  }

  const pool = Array.from(songs.values(), (song) => {
    const artist = artistOf(song);
    const artistWeight = artist == null ? 0 : artistWeights.get(artist) ?? 0;
    const tagWeight = Math.max(0, ...(song.tags ?? []).map((tag) => tagWeights.get(tag) ?? 0));
    const affinity = Math.log1p(artistWeight) * 0.8 + Math.log1p(tagWeight) * 0.55;
    // Keep what was just playing as a signal, not the first thing to repeat.
    const age = now.getTime() - (last.get(song.id) ?? -Infinity);
    const score = ((weights.get(song.id) ?? 0) + affinity) * (age >= 0 && age < 3_600_000 ? 0.2 : 1);
    return { song, artist, score, familiar: weights.has(song.id) };
  });
  const selected: Song[] = [];
  const artistCounts = new Map<number, number>();
  const recordings = new Set<string>();
  while (selected.length < 24 && pool.length) {
    // Keep one slot in four for a related track outside recent and top.
    // Both pools can fill in when the other is empty, even on first launch.
    const explore = selected.length % 4 === 3;
    const previous = selected.length ? artistOf(selected[selected.length - 1]) : undefined;
    let best = -1;
    let bestPriority = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const { song, artist, score, familiar } = pool[i];
      if (song.isrc && recordings.has(song.isrc)) continue;
      const count = artist == null ? 0 : artistCounts.get(artist) ?? 0;
      // Avoid adjacent tracks by the same artist before considering which
      // pool is due. Two tracks by a favourite are fine; three need a reason.
      const differentArtist = artist == null || artist !== previous;
      const priority = (differentArtist ? 2 : 0) + (explore !== familiar ? 1 : 0);
      const rank = score - 0.5 * count - 2 * Math.max(0, count - 1);
      if (priority > bestPriority || (priority === bestPriority && rank > bestScore)) {
        best = i;
        bestPriority = priority;
        bestScore = rank;
      }
    }
    if (best < 0) break;
    const { song, artist } = pool.splice(best, 1)[0];
    selected.push(song);
    if (artist != null) artistCounts.set(artist, (artistCounts.get(artist) ?? 0) + 1);
    if (song.isrc) recordings.add(song.isrc);
  }
  return {
    ...momentSummary,
    description_key: weights.size ? "forThisHour" : "forThisHourStarter",
    songs: selected,
  };
}
