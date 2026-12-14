import type { Song } from "@/domain/song";
import { formatArtists } from "@/domain/format";
import { normalizeText } from "@/domain/rank";

export type Window = "all" | "today" | "yesterday" | "evening";
export interface Listen { id: string; song: Song; source: string | null; played_at: string }
export interface Timeline { items: Listen[]; cursor: string | null; grouped?: boolean }

export function bounds(filter: Window, now: Date) {
  if (filter === "all") return {};
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (filter !== "today") start.setDate(start.getDate() - 1);
  // Calendar days can be 23 or 25 hours across a DST boundary.
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  if (filter === "evening") start.setHours(18);
  return { from: start.toISOString(), until: end.toISOString() };
}

export function visibleListens(events: Listen[], term: string) {
  const match = normalizeText(term);
  if (!match) return events;
  return events.filter(({ song }) =>
    normalizeText(song.title).includes(match) || normalizeText(formatArtists(song)).includes(match));
}

export function playlistSeed(newestFirst: Listen[]) {
  // Playlist membership is unique. Preserve the first occurrence in
  // listening order. History itself always retains every repetition.
  return Array.from(new Set(newestFirst.map(event => event.song.id).reverse()));
}
