import type { RecentlyPlayedSong } from "@/api/queries/playEvents";
import type { Song } from "@/domain/song";
import { manualQueueEntries } from "@/player/queueOps";
import type { VizSection } from "../../../viz/protocol";

const DAY = 86_400_000;

export type PickReason =
  | { kind: "away"; days: number }
  | { kind: "album"; anchor: string }
  | { kind: "added" | "library" };
export type DailyPick = { song: Song; reason: PickReason };

function sameAlbum(a?: Song, b?: Song, protectUnknown = false) {
  if (!a?.album?.trim() || a.album !== b?.album) return false;
  const artist = a.artists?.find(x => x.role === "primary")?.artist_id;
  if (artist == null || !b.artists?.some(x => x.role === "primary")) return protectUnknown;
  return b.artists.some(x => x.role === "primary" && x.artist_id === artist);
}

function seed(text: string) {
  let value = 0;
  for (const char of text) value = Math.imul(value, 31) + char.charCodeAt(0) | 0;
  return value >>> 0;
}

export const personalSong = (song: Song, owner: string) =>
  song.user_id === owner && !song.audio_url && !song.jam_song && !song.dj_clip &&
  !!(song.audio_media_id || song.compressed_audio_media_id);

export function dailyPicks(
  owner: string, day: string, now: number, recent: RecentlyPlayedSong[],
  latest: Song[], anchor?: Song, siblings: Song[] = [],
): DailyPick[] {
  const picks: DailyPick[] = [];
  const available = (song: Song) => personalSong(song, owner) &&
    !picks.some(p => p.song.id === song.id || (song.isrc && song.isrc === p.song.isrc));
  function choose(pool: Song[], reason: (song: Song) => PickReason) {
    const fresh = pool.filter(available);
    if (!fresh.length) return;
    const song = fresh[seed(owner + day + picks.length) % fresh.length]!;
    picks.push({ song, reason: reason(song) });
  }
  const last = new Map<number, number>();
  for (const row of recent) {
    const stamp = Date.parse(row.last_played_at);
    if (Number.isFinite(stamp)) last.set(row.song.id, Math.max(stamp, last.get(row.song.id) ?? 0));
  }
  const days = (song: Song) => Math.floor((now - (last.get(song.id) ?? now)) / DAY);
  const history = recent.map(r => r.song);
  choose(history.filter(song => days(song) >= 14), song => ({ kind: "away", days: days(song) }));
  if (anchor && personalSong(anchor, owner)) {
    const sides = siblings.filter(s => s.id !== anchor.id && (!anchor.isrc || s.isrc !== anchor.isrc)
      && sameAlbum(anchor, s) && available(s));
    const lessRecent = sides.filter(s => !last.has(s.id) || days(s) >= 14);
    choose(lessRecent.length ? lessRecent : sides, () => ({ kind: "album", anchor: anchor.title }));
  }
  choose(latest.filter(s => {
    const age = now - Date.parse(s.created_at);
    return age >= 0 && age <= 30 * DAY;
  }), () => ({ kind: "added" }));
  const pool = [...latest, ...history, ...siblings];
  for (let i = picks.length; i < 3; i++) choose(pool, () => ({ kind: "library" }));
  return picks;
}

export function previewStart(duration: number, seconds: number, sections?: readonly VizSection[]) {
  if (!Number.isFinite(duration) || duration <= seconds) return 0;
  const last = duration - seconds;
  const peaks = sections?.filter(s => s.big && s.t >= 0 && s.t / 1000 <= last)
    .sort((a, b) => b.intensity - a.intensity);
  return peaks?.length ? peaks[0]!.t / 1000 : Math.min(last, duration / 3);
}

export type Direction = "rise" | "steady" | "ease";
export const tempo = (s?: Song) => s?.bpm && Number.isFinite(s.bpm) && s.bpm > 0 ? s.bpm : null;

/** Reorder a bounded window. Keep complete album runs even at its edges. */
export function planJourney(
  queue: readonly Song[], order: readonly number[], index: number, direction: Direction,
  album: boolean, bpm: (song?: Song) => number | null = tempo,
) {
  const end = Math.min(order.length, index + 13);
  const manual = manualQueueEntries(order);
  const at = (i: number) => queue[order[i] ?? -1];
  const slots: number[] = [];
  const pinned = new Set<number>();
  for (let i = index + 1; i < end; i++) {
    const song = at(i);
    if (album || !manual || manual.has(order[i]!) || !song || song.jam_song || song.dj_clip ||
        song.audio_url || sameAlbum(at(i - 1), song, true) || sameAlbum(song, at(i + 1), true)) {
      pinned.add(i);
    } else if (bpm(song)) slots.push(i);
  }
  const baseline = bpm(at(index)) ?? bpm(at(slots[0] ?? -1)) ?? 0;
  const score = (i: number) => {
    const value = bpm(at(i))!;
    return direction === "steady" ? Math.abs(value - baseline) : direction === "ease" ? -value : value;
  };
  const sorted = [...slots].sort((a,b) => score(a) - score(b));
  const next = [...order];
  slots.forEach((i,j) => { next[i] = order[sorted[j]!]!; });
  return { next, pinned, end, changed: slots.some(i => order[i] !== next[i]), movable: slots.length };
}
