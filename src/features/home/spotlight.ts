import { artistDisplayName, artistRouteSegment, type AlbumSummary } from "@/domain/album";
import type { RecentlyPlayedAlbum } from "@/api/queries/playEvents";

export interface SpotlightAlbum {
  name: string;
  artist: string;
  segment: string;
  mediaId: string;
  days: number | null;
}

export function spotlightAlbums(recent: RecentlyPlayedAlbum[], library: AlbumSummary[], now: number) {
  const result = new Map<string, SpotlightAlbum>();
  const append = (row: AlbumSummary, days: number | null) => {
    const artist = artistDisplayName(row.artist);
    const segment = row.artist_slug || artistRouteSegment(row.artist);
    if (!row.name || !artist || !segment || !row.artwork_media_id) return;
    const key = JSON.stringify([segment, row.name]);
    if (result.has(key)) return;
    result.set(key, { name: row.name, artist, segment, mediaId: row.artwork_media_id, days });
  };
  // Only claim a listening interval when the history actually establishes it.
  for (const row of recent.slice().reverse()) {
    const days = Math.floor((now - Date.parse(row.last_played_at)) / 86400000);
    if (days >= 7) append({ ...row, name: row.album, artist_slug: null }, days);
  }
  for (const row of library) append(row, null);
  return [...result.values()];
}
