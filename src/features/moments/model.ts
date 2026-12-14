import { formatArtists } from "@/domain/format";
import type { SongId } from "@/domain/ids";
import type { Song } from "@/domain/song";
import { MIN_AB_GAP_S } from "@/player/abLoop";

export interface Interval {
  start: number;
  end: number | null;
}

export interface Passage extends Interval {
  title: string;
  artist: string;
  isrc: string | null;
  duration: number;
}

export interface Moment extends Passage {
  songId: SongId;
  mediaId: string | null;
  artwork: string | null;
}

export const inBounds = ({ start, end }: Interval, duration: number): boolean =>
  Number.isFinite(duration) && Number.isFinite(start) && start >= 0 && start < duration &&
  (end === null || (Number.isFinite(end) && end <= duration && end - start >= MIN_AB_GAP_S));

/** A shorter edition may contain the listening point, but not the complete
 * loop. Keep the point usable after confirmation without inventing a new B. */
export function playableRange(passage: Interval, duration: number, loop: boolean): Interval | null {
  const range = { start: passage.start, end: loop ? passage.end : null };
  return inBounds(range, duration) ? range : null;
}

export const identity = (song: Song) => song.audio_media_id ?? song.compressed_audio_media_id ?? null;

export const isLibrarySong = (song: Song | null, owner: string | null): song is Song =>
  !!owner && !!song && song.user_id === owner && song.id > 0 &&
  !song.audio_url && !song.dj_clip && !song.jam_song;

export function makeMoment(song: Song, duration: number, interval: Interval): Moment {
  return {
    title: song.title, artist: formatArtists(song), isrc: song.isrc ?? null, duration,
    start: interval.start, end: interval.end, songId: song.id, mediaId: identity(song),
    artwork: song.compressed_artwork_media_id ?? song.artwork_media_id ?? null,
  };
}

export const momentKey = (m: Moment) => JSON.stringify([m.songId, m.mediaId, m.start, m.end]);

export function sections(raw: readonly { t: number }[] | undefined, duration: number): Interval[] {
  const starts = Array.from(new Set((raw ?? []).map(({ t }) => t / 1000)
    .filter((time) => Number.isFinite(time) && time >= 0 && time < duration))).sort((a, b) => a - b);
  return starts.map((start, i) => ({ start, end: starts[i + 1] ?? duration }))
    .filter((part) => inBounds(part, duration));
}

export function lineRange(lines: readonly { time: number }[], first: number, last: number, duration: number) {
  const low = Math.min(first, last);
  const high = Math.max(first, last);
  if (!lines[low] || !lines[high]) return null;
  const start = Math.max(0, lines[low].time);
  // Translations and duets can give several lines the same timestamp.
  const next = lines.slice(high + 1).find((l) => l.time > lines[high].time);
  const end = Math.min(next?.time ?? duration, duration);
  return end > lines[high].time && inBounds({ start, end }, duration) ? { start, end } : null;
}

export const rehearsalVoice = (pass: number, blend: boolean, instrumental: boolean) =>
  pass < 1 || !instrumental ? 1 : blend && pass === 1 ? 0.5 : 0;

const normalized = (s: string) => s.normalize("NFC").trim().toLowerCase();

export function sameRecording(p: Passage, song: Song): boolean {
  if (Math.abs(p.duration - song.duration) > 1) return false;
  if ("mediaId" in p) return !!p.mediaId && p.mediaId === identity(song);
  return !!p.isrc && !!song.isrc && normalized(song.isrc) === normalized(p.isrc) &&
    normalized(song.title) === normalized(p.title);
}

export const matchCandidate = (p: Passage, song: Song): boolean =>
  sameRecording(p, song) || (!!p.artist && normalized(formatArtists(song)) === normalized(p.artist)) ||
  normalized(song.title) === normalized(p.title);

// Only a description. No internal ids, source URLs, media tokens or permissions.
export function shareUrl({ title, artist, duration, isrc, start, end }: Passage, native = false): string {
  const payload = JSON.stringify([title, artist, duration, isrc, start, end]);
  const base = native ? "omsmusic://moments" : "https://music.omelhorsite.pt/moments";
  return base + "?passage=" + encodeURIComponent(payload);
}

const validLabel = (v: unknown): v is string =>
  typeof v === "string" && v.length <= 512 && !/\p{Cc}/u.test(v);

export function readPassage(raw: unknown): Passage | null {
  if (typeof raw !== "string" || raw.length > 2048) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length !== 6) return null;
    const [title, artist, duration, isrc, start, end] = parsed;
    if (!validLabel(title) || !title.trim() || !validLabel(artist) ||
        (isrc !== null && !validLabel(isrc)) || !inBounds({ start, end }, duration)) return null;
    return { title, artist, duration, isrc, start, end };
  } catch {
    return null;
  }
}

export function isMoment(m: Moment): boolean {
  return !!m && Number.isSafeInteger(m.songId) && m.songId > 0 &&
    (m.mediaId === null || typeof m.mediaId === "string") &&
    (m.artwork === null || typeof m.artwork === "string") &&
    typeof m.title === "string" && typeof m.artist === "string" &&
    (m.isrc === null || typeof m.isrc === "string") && inBounds(m, m.duration);
}
