/** Search and import use the same authenticated endpoints as OMS Import. */
export const SOURCES = { youtube: "YouTube", spotify: "Spotify" };
export type Source = keyof typeof SOURCES;

export interface Hit {
  kind: string;
  source: Source;
  source_id: string;
  source_url: string;
  title: string;
  artist?: string;
  album?: string;
  duration_ms?: number;
  isrc?: string;
  artwork_url?: string;
}

// An older Import server may still return a combined list.
export const hitsFor = (source: Source, tracks: Hit[]) =>
  tracks.filter((t) => t?.kind === "track" && t.source === source && t.source_id && t.title &&
    (source === "youtube" ? /^[a-zA-Z0-9_-]{11}$/.test(t.source_id) : !!t.artist));

export const searchHref = (source: Source, query: string) =>
  `https://import.omelhorsite.pt/?${new URLSearchParams({ q: query, source })}`;

export type Job = { id: number; state: string };
export const following = (job?: Job) =>
  !!job?.id && (job.state === "pending" || job.state === "processing");

export function importPayload(track: Hit) {
  const match = {
    source_provider: track.source,
    source_id: track.source_id,
    search_title: track.title,
    search_artist: track.artist,
    expected_duration_s: track.duration_ms ? track.duration_ms / 1000 : undefined,
  };
  // The uploader and thumbnail are never authoritative. The catalogue
  // resolves these, or holds the import for manual confirmation.
  if (track.source === "youtube") return { ...match, source_url: `https://www.youtube.com/watch?v=${track.source_id}` };
  return {
    ...match,
    search_album: track.album,
    override_title: track.title,
    override_artist: track.artist,
    override_album: track.album,
    artwork_url: track.artwork_url,
    isrc: track.isrc,
  };
}
