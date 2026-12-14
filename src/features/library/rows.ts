/**
 * Library row assembly (FR-35), pure so the filter and badge rules are
 * unit-testable. Rows carry their own artwork chain result, so a row with
 * no cover falls through to the ONE shared placeholder photo like every
 * other surface (FR-21) - never a letter tile.
 */
import type { Href } from "expo-router";
import type { AlbumSummary } from "@/domain/album";
import { artistDisplayName, artistRouteSegment } from "@/domain/album";
import type { Artist } from "@/domain/artist";
import {
  artistImageSource,
  playlistArtworkSource,
  type ArtworkSource,
} from "@/domain/artwork";
import { albumKey, artistKey } from "@/domain/albumKey";
import type { Playlist } from "@/domain/playlist";
import { isSystemPlaylist } from "@/domain/playlist";
import { normalizeText } from "@/domain/rank";
import type { RecentCollection } from "@/lib/recentCollections";
import { albumRoute, artistRoute, playlistRoute } from "@/lib/routes";

/** "downloaded": playlists, álbuns e artistas que ficam no aparelho (FR-87). */
export type LibraryFilter = "all" | "playlists" | "artists" | "albums" | "downloaded";

/**
 * Ordem da lista. "default" é a de sempre (a do servidor); "recent" põe à
 * frente o que se ouviu por último neste aparelho; "name" é A-Z; "added" é a
 * mais recente primeiro, só onde o servidor dá a data.
 */
export type LibrarySort = "default" | "recent" | "name" | "added";

export interface RecentRef {
  kind: RecentCollection["kind"];
  key: string;
}

export interface LibraryRow {
  key: string;
  kind: "playlist" | "artist" | "album";
  name: string;
  subtitle: string;
  artwork: ArtworkSource;
  route: Href;
  /** Synced playlist: said in the meta line only, never an edit affordance. */
  system: boolean;
  circular: boolean;
  /** The pinned Liked Songs entry: bold name, immune to the filter pills. */
  pinned?: boolean;
  /** Fica no aparelho (colecção offline, FR-87). */
  downloaded?: boolean;
  /** Criação no servidor, em ms; null onde o servidor não a dá (álbuns). */
  createdAt?: number | null;
  /** Como a última escuta local (lib/recentCollections) conhece esta linha. */
  recentRefs?: RecentRef[];
}

export interface LibraryRowLabels {
  playlistKind: string;
  artistKind: string;
  albumKind: string;
  synced: string;
  /** "Descarregada": acrescenta-se à segunda linha de uma colecção offline. */
  downloaded?: string;
}

export interface LibraryBuildOptions {
  /** A colecção (chave offline) está descarregada? Sem isto nada o está. */
  isOffline?: (key: string) => boolean;
}

export interface LibrarySources {
  playlists: Playlist[];
  artists: Artist[];
  albums: AlbumSummary[];
}

/** "Descarregadas" junta os três tipos e só deixa passar o que está no aparelho. */
const wants = (
  filter: LibraryFilter,
  kind: Exclude<LibraryFilter, "all" | "downloaded">,
): boolean => filter === "all" || filter === "downloaded" || filter === kind;

const toMs = (value: string | null | undefined): number | null => {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
};

/**
 * The local search predicate: name OR subtitle, case- and accent-insensitive
 * ("paiao" finds "Paião", the same folding the search page ranks with).
 */
export const rowMatchesSearch = (row: LibraryRow, search: string): boolean => {
  const needle = normalizeText(search);
  if (!needle) return true;
  return (
    normalizeText(row.name).includes(needle) || normalizeText(row.subtitle).includes(needle)
  );
};

/**
 * The pinned Liked Songs row (owner request 2026-08-14): sits ABOVE the
 * assembled rows on both library surfaces no matter which pill is active -
 * liked songs are the one collection every account owns, so no filter may
 * hide it. Deliberately NOT part of buildLibraryRows: pills must never
 * filter it, so callers prepend it themselves (gated only by the search
 * text, through rowMatchesSearch like any other row).
 */
export const likedLibraryRow = (name: string, kindLabel: string): LibraryRow => ({
  key: "liked",
  kind: "playlist",
  name,
  subtitle: kindLabel,
  artwork: { kind: "likedHeart" },
  route: "/liked",
  system: false,
  circular: false,
  pinned: true,
});

const withDownloaded = (
  subtitle: string,
  downloaded: boolean,
  labels: LibraryRowLabels,
): string => (downloaded && labels.downloaded ? `${subtitle} • ${labels.downloaded}` : subtitle);

export const buildLibraryRows = (
  filter: LibraryFilter,
  sources: LibrarySources,
  search: string,
  labels: LibraryRowLabels,
  options: LibraryBuildOptions = {},
): LibraryRow[] => {
  const out: LibraryRow[] = [];
  const { isOffline } = options;

  if (wants(filter, "playlists")) {
    for (const playlist of sources.playlists) {
      const system = isSystemPlaylist(playlist);
      const downloaded = isOffline?.(String(playlist.id)) ?? false;
      out.push({
        key: `playlist-${playlist.id}`,
        kind: "playlist",
        name: playlist.name,
        subtitle: withDownloaded(
          system ? `${labels.playlistKind} • ${labels.synced}` : labels.playlistKind,
          downloaded,
          labels,
        ),
        artwork: playlistArtworkSource(playlist),
        route: playlistRoute(playlist.id),
        system,
        circular: false,
        downloaded,
        createdAt: toMs(playlist.created_at),
        recentRefs: [{ kind: "playlist", key: String(playlist.id) }],
      });
    }
  }

  if (wants(filter, "artists")) {
    for (const artist of sources.artists) {
      if (!artist?.name) continue;
      // O ecrã do artista só guarda offline com a ficha (artistKey(slug)).
      const downloaded = artist.slug ? (isOffline?.(artistKey(artist.slug)) ?? false) : false;
      out.push({
        key: `artist-${artist.id}`,
        kind: "artist",
        name: artist.name,
        subtitle: withDownloaded(labels.artistKind, downloaded, labels),
        artwork: artistImageSource(artist, "sm"),
        route: artistRoute(artist.slug || artist.name),
        system: false,
        circular: true,
        downloaded,
        createdAt: toMs(artist.created_at),
        recentRefs: [],
      });
    }
  }

  if (wants(filter, "albums")) {
    for (const album of sources.albums) {
      if (!album.name) continue;
      const artistName = artistDisplayName(album.artist);
      const segment = album.artist_slug ?? artistRouteSegment(album.artist) ?? "null";
      // O ecrã do álbum usa o slug do artista principal da faixa, que quase
      // sempre é o do segmento; tentam-se os dois.
      const offlineKeys = new Set([albumKey(segment, album.name)]);
      if (typeof album.artist === "object" && album.artist?.slug) {
        offlineKeys.add(albumKey(album.artist.slug, album.name));
      }
      const downloaded = isOffline ? [...offlineKeys].some((key) => isOffline(key)) : false;
      const recentKeys = new Set([`${segment}::${album.name}`]);
      if (typeof album.artist === "object" && album.artist?.slug) {
        recentKeys.add(`${album.artist.slug}::${album.name}`);
      }
      out.push({
        key: `album-${segment}-${album.name}`,
        kind: "album",
        name: album.name,
        subtitle: withDownloaded(
          artistName ? `${labels.albumKind} • ${artistName}` : labels.albumKind,
          downloaded,
          labels,
        ),
        artwork: album.artwork_media_id
          ? { kind: "node", nodeId: album.artwork_media_id }
          : { kind: "placeholder" },
        route: albumRoute(segment, album.name),
        system: false,
        circular: false,
        downloaded,
        createdAt: null,
        recentRefs: [...recentKeys].map((key) => ({ kind: "album" as const, key })),
      });
    }
  }

  const scoped = filter === "downloaded" ? out.filter((row) => row.downloaded) : out;
  if (!search.trim()) return scoped;
  return scoped.filter((row) => rowMatchesSearch(row, search));
};

/** Which orders make sense for a filter (an order with no data is not offered). */
export const sortsFor = (filter: LibraryFilter): LibrarySort[] => {
  switch (filter) {
    // Álbuns não trazem data de criação.
    case "albums":
      return ["default", "recent", "name"];
    // Artistas não entram na última escuta local (só colecções).
    case "artists":
      return ["default", "name", "added"];
    default:
      return ["default", "recent", "name", "added"];
  }
};

/** The sort in force: one the filter cannot honour falls back to the default. */
export const effectiveSort = (filter: LibraryFilter, sort: LibrarySort): LibrarySort =>
  sortsFor(filter).includes(sort) ? sort : "default";

const collator = (): Intl.Collator | null => {
  try {
    return new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
  } catch {
    return null;
  }
};

/**
 * Orders library rows. Stable: whatever a sort cannot place keeps the order it
 * came in (after what it can place), so a half-dated list never reshuffles.
 * The pinned Liked Songs row is not passed through here; callers prepend it.
 */
export const sortLibraryRows = (
  rows: LibraryRow[],
  sort: LibrarySort,
  recents: readonly RecentCollection[] = [],
): LibraryRow[] => {
  if (sort === "default") return rows;

  if (sort === "name") {
    const cmp = collator();
    return rows
      .map((row, index) => ({ row, index }))
      .sort((a, b) => {
        const byName = cmp
          ? cmp.compare(a.row.name, b.row.name)
          : normalizeText(a.row.name).localeCompare(normalizeText(b.row.name));
        return byName || a.index - b.index;
      })
      .map((entry) => entry.row);
  }

  const stamp = (row: LibraryRow): number | null => {
    if (sort === "added") return row.createdAt ?? null;
    let best: number | null = null;
    for (const ref of row.recentRefs ?? []) {
      const hit = recents.find((r) => r.kind === ref.kind && r.key === ref.key);
      if (hit && (best === null || hit.at > best)) best = hit.at;
    }
    return best;
  };

  return rows
    .map((row, index) => ({ row, index, at: stamp(row) }))
    .sort((a, b) => {
      if (a.at !== null && b.at !== null) return b.at - a.at || a.index - b.index;
      if (a.at !== null) return -1;
      if (b.at !== null) return 1;
      return a.index - b.index;
    })
    .map((entry) => entry.row);
};

/** Prepare once per collection/sort change. Keep the two fields separate so
 * a phrase spanning title and subtitle is never a spurious match. */
export const indexLibraryRows = (rows: LibraryRow[]) =>
  rows.map(row => ({ row, name: normalizeText(row.name), subtitle: normalizeText(row.subtitle) }));

export function filterLibraryRows(index: ReturnType<typeof indexLibraryRows>, search: string) {
  const needle = normalizeText(search);
  return index.filter(({ name, subtitle }) =>
    !needle || name.includes(needle) || subtitle.includes(needle)).map(({ row }) => row);
}
