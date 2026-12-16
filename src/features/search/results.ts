/**
 * Pure search-result shaping (FR-30, FR-33). No I/O and no React so the
 * ranking rules are unit-testable: the backend LIKE-matches and returns
 * rows ALPHABETICALLY, so every list is re-ranked client-side before a
 * single row is drawn - without it "carlos" leads with "Agrupamento
 * Escolas D. Carlos I" and buries "Carlos Paiao".
 */
import type { Href } from "expo-router";
import type { AlbumSummary } from "@/domain/album";
import { artistDisplayName, artistRouteSegment } from "@/domain/album";
import type { Artist } from "@/domain/artist";
import { artistNamesList, formatArtists, primaryArtists } from "@/domain/format";
import type { Playlist } from "@/domain/playlist";
import { matchScore, rankByMatch } from "@/domain/rank";
import type { Song } from "@/domain/song";
import { albumRoute } from "@/lib/routes";

/** Top 3 per kind in the suggestion dropdown (web MAX_PER_KIND). */
export const MAX_SUGGESTIONS_PER_KIND = 3;

export interface SearchAlbumHit {
  name: string;
  /** Display name of the album artist (may be a legacy bare string). */
  artist: string | null;
  /** Route segment, RAW: artist_slug when the backend knows it, else the name. */
  artistSegment: string | null;
  artworkFsNodeId: string | null;
}

export interface SearchArtistEntry {
  name: string;
  /** Route segment, RAW: roster slug when known, else the plain name. */
  segment: string;
  /** Present only for direct /artists hits (enables the image chain). */
  artist?: Artist;
}

export type SearchFilter = "all" | "songs" | "playlists" | "albums" | "artists";

export type TopResult =
  | { kind: "song"; song: Song }
  | { kind: "artist"; entry: SearchArtistEntry }
  | { kind: "album"; album: SearchAlbumHit }
  | { kind: "playlist"; playlist: Playlist };

export type SearchSuggestion = TopResult;

/** Album summaries -> ranked, name-bearing hits (nameless rows are dropped). */
export const toAlbumHits = (albums: AlbumSummary[], term: string): SearchAlbumHit[] =>
  rankByMatch(
    albums
      .filter((album): album is AlbumSummary & { name: string } => !!album.name)
      .map((album) => ({
        name: album.name,
        artist: artistDisplayName(album.artist),
        artistSegment: album.artist_slug ?? artistRouteSegment(album.artist),
        artworkFsNodeId: album.artwork_media_id,
      })),
    term,
    (album) => album.name,
  );

const entryFromArtist = (artist: Artist): SearchArtistEntry => ({
  name: artist.name,
  segment: artist.slug || artist.name,
  artist,
});

/**
 * The Artists section list (FR-33): direct /artists hits FIRST so their
 * slugs survive, then unique names harvested from matched songs and
 * albums, deduped case-insensitively, then re-ranked as one list.
 */
export const deriveArtistEntries = (
  directArtists: Artist[],
  songs: Song[],
  albums: SearchAlbumHit[],
  term: string,
): SearchArtistEntry[] => {
  const seen = new Set<string>();
  const out: SearchArtistEntry[] = [];

  const push = (entry: SearchArtistEntry | null): void => {
    if (!entry || !entry.name) return;
    const key = entry.name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(entry);
  };

  for (const artist of directArtists) push(entryFromArtist(artist));

  for (const song of songs) {
    const primaries = primaryArtists(song);
    if (primaries.length > 0) {
      for (const primary of primaries) {
        push({
          name: primary.name,
          segment: primary.slug || primary.name,
        });
      }
      continue;
    }
    for (const name of artistNamesList(song.artist_names)) {
      push({ name, segment: name });
    }
  }

  for (const album of albums) {
    if (!album.artist) continue;
    push({
      name: album.artist,
      segment: album.artistSegment ?? album.artist,
    });
  }

  return rankByMatch(out, term, (entry) => entry.name);
};

export interface SearchLists {
  songs: Song[];
  /** Direct /artists resource hits, already ranked. */
  directArtists: Artist[];
  /** Direct hits merged with derived names, already ranked. */
  artists: SearchArtistEntry[];
  albums: SearchAlbumHit[];
  playlists: Playlist[];
}

/**
 * Top-result priority (FR-33): with a kind filter active ONLY that kind may
 * answer (a filter that has nothing returns null, it never borrows a song
 * from another kind: "Álbuns" with one matching song used to report a top
 * result nobody could see, which hid the empty message); on "all" a DIRECT
 * artist hit beats everything (the user typed an artist), then song > album
 * > playlist, and a derived artist is the last resort.
 */
export const pickTopResult = (
  filter: SearchFilter,
  lists: SearchLists,
): TopResult | null => {
  const { songs, directArtists, artists, albums, playlists } = lists;

  if (filter === "songs") return songs[0] ? { kind: "song", song: songs[0] } : null;
  if (filter === "artists")
    return artists[0] ? { kind: "artist", entry: artists[0] } : null;
  if (filter === "albums") return albums[0] ? { kind: "album", album: albums[0] } : null;
  if (filter === "playlists")
    return playlists[0] ? { kind: "playlist", playlist: playlists[0] } : null;

  if (directArtists[0]) return { kind: "artist", entry: entryFromArtist(directArtists[0]) };
  if (songs[0]) return { kind: "song", song: songs[0] };
  if (albums[0]) return { kind: "album", album: albums[0] };
  if (playlists[0]) return { kind: "playlist", playlist: playlists[0] };
  if (artists[0]) return { kind: "artist", entry: artists[0] };
  return null;
};

export type SearchKind = Exclude<SearchFilter, "all">;

/** What one of the four searches is doing. */
export interface KindState {
  count: number;
  loading: boolean;
  error: boolean;
}

export type SearchKindStates = Record<SearchKind, KindState>;

export type SearchView =
  | { status: "loading" }
  | { status: "ready" }
  /** `kinds`: which of the searches that feed the active filter failed. */
  | { status: "error"; kinds: SearchKind[] }
  /** `alternative`: another kind that DOES have hits, to offer in one tap. */
  | { status: "empty"; alternative: { kind: SearchKind; count: number } | null };

/** Offered in this order when the active filter is empty. */
const ALTERNATIVE_ORDER: SearchKind[] = ["songs", "albums", "playlists", "artists"];

/**
 * Which searches feed a filter. Artists are also harvested from the matched
 * songs and albums (deriveArtistEntries), so the Artists filter is not
 * finished, nor failed, until those two have answered as well.
 */
export const kindsBehind = (filter: SearchFilter): SearchKind[] => {
  switch (filter) {
    case "all":
      return ["songs", "artists", "albums", "playlists"];
    case "artists":
      return ["artists", "songs", "albums"];
    default:
      return [filter];
  }
};

/**
 * Loading, error, empty or ready for the ACTIVE filter (audit 07). The page
 * used to decide from the best result across every kind, so a filter that
 * found nothing drew a blank screen, and a request that failed looked like
 * "no results". Rules: hits win; otherwise a search still running is
 * loading; otherwise a failed search is an error (a failure is never
 * reported as an absence); only then is it truly empty.
 */
export const resolveSearchView = (
  filter: SearchFilter,
  states: SearchKindStates,
): SearchView => {
  const behind = kindsBehind(filter);
  const hits =
    filter === "all"
      ? ALTERNATIVE_ORDER.reduce((sum, kind) => sum + states[kind].count, 0)
      : states[filter].count;
  if (hits > 0) return { status: "ready" };

  if (behind.some((kind) => states[kind].loading)) return { status: "loading" };

  const failed = behind.filter((kind) => states[kind].error);
  if (failed.length > 0) return { status: "error", kinds: failed };

  const alternative =
    filter === "all"
      ? null
      : (ALTERNATIVE_ORDER.filter((kind) => kind !== filter)
          .map((kind) => ({ kind, count: states[kind].count }))
          .find((entry) => entry.count > 0) ?? null);
  return { status: "empty", alternative };
};

/** Suggestion dropdown: top 3 per kind, in order songs, artists, albums, playlists. */
export const buildSuggestions = (lists: {
  songs: Song[];
  directArtists: Artist[];
  albums: SearchAlbumHit[];
  playlists: Playlist[];
}): SearchSuggestion[] => {
  const out: SearchSuggestion[] = [];
  for (const song of lists.songs.slice(0, MAX_SUGGESTIONS_PER_KIND)) {
    out.push({ kind: "song", song });
  }
  for (const artist of lists.directArtists.slice(0, MAX_SUGGESTIONS_PER_KIND)) {
    out.push({ kind: "artist", entry: entryFromArtist(artist) });
  }
  for (const album of lists.albums.slice(0, MAX_SUGGESTIONS_PER_KIND)) {
    out.push({ kind: "album", album });
  }
  for (const playlist of lists.playlists.slice(0, MAX_SUGGESTIONS_PER_KIND)) {
    out.push({ kind: "playlist", playlist });
  }
  return out;
};

/** Album route for a hit; a missing artist keeps the literal "null". */
export const albumHitRoute = (album: SearchAlbumHit): Href =>
  albumRoute(album.artistSegment, album.name);

export const suggestionKey = (hit: SearchSuggestion): string => {
  switch (hit.kind) {
    case "song": return `song:${hit.song.id}`;
    case "playlist": return `playlist:${hit.playlist.id}`;
    case "artist": return `artist:${hit.entry.artist?.id ?? hit.entry.segment}`;
    case "album": return `album:${JSON.stringify([hit.album.artistSegment, hit.album.name])}`;
  }
};

/** Follow an explicit keyboard selection through reordering. If a candidate
 * disappears, Enter opens the complete search instead of playing its replacement. */
export const highlightedSuggestion = (hits: SearchSuggestion[], key: string | null, preview = false): number => {
  if (key === null) return preview ? hits.length : 0;
  const index = hits.findIndex((hit) => suggestionKey(hit) === key);
  return index < 0 ? hits.length : index;
};

export const previewSuggestions = (previous: SearchSuggestion[], term: string): SearchSuggestion[] => {
  const label = (hit: SearchSuggestion): string => {
    switch (hit.kind) {
      case "song": return hit.song.title;
      case "artist": return hit.entry.name;
      case "album": return hit.album.name;
      case "playlist": return hit.playlist.name;
    }
  };
  const matches = previous.filter((hit) => {
    if (matchScore(label(hit), term)) return true;
    if (hit.kind !== "song") return false;
    const artist = formatArtists(hit.song);
    return !!artist && (matchScore(`${artist} ${hit.song.title}`, term) > 0 ||
      matchScore(`${hit.song.title} ${artist}`, term) > 0);
  });
  return rankByMatch(matches, term, label);
};
