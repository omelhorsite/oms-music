/**
 * FR-35 row assembly: pills decide which kinds are built, the local filter
 * matches name OR subtitle, synced playlists are flagged (synced marker,
 * never an edit affordance) and the liked mirror always draws the purple
 * heart artwork instead of any stored cover.
 */
import { describe, expect, it } from "bun:test";
import { completedStore } from "../completedCollections";
import type { AlbumSummary } from "@/domain/album";
import type { Artist } from "@/domain/artist";
import type { Playlist } from "@/domain/playlist";
import type { RecentCollection } from "@/lib/recentCollections";
import {
  buildLibraryRows, indexLibraryRows, filterLibraryRows,
  effectiveSort,
  likedLibraryRow,
  rowMatchesSearch,
  sortLibraryRows,
  sortsFor,
  type LibrarySources,
} from "../rows";

const labels = {
  playlistKind: "Playlist",
  artistKind: "Artist",
  albumKind: "Album",
  synced: "Synced",
};

const playlist = (id: number, name: string, extra: Partial<Playlist> = {}): Playlist =>
  ({ id, name, source_kind: "manual", source_external_id: null, ...extra }) as Playlist;

const artist = (id: number, name: string, slug = ""): Artist =>
  ({ id, name, slug }) as unknown as Artist;

const album = (name: string | null, artistValue: AlbumSummary["artist"] = null): AlbumSummary => ({
  name,
  artist: artistValue,
  artist_slug: null,
  artwork_media_id: null,
});

const sources: LibrarySources = {
  playlists: [
    playlist(1, "Road trip"),
    playlist(2, "Kept in sync", { synced: true }),
    playlist(3, "Liked", { synced: true, source_external_id: "liked" }),
    playlist(4, "Old cache", { source_kind: "other" }),
  ],
  artists: [artist(10, "Xutos & Pontapes", "xutos-pontapes"), artist(11, "Rui Veloso")],
  albums: [album("Circo de Feras", "Xutos & Pontapes"), album(null)],
};

describe("buildLibraryRows", () => {
  it("builds only the kinds the active pill asks for", () => {
    expect(buildLibraryRows("playlists", sources, "", labels)).toHaveLength(4);
    expect(buildLibraryRows("artists", sources, "", labels)).toHaveLength(2);
    // The nameless album row is dropped.
    expect(buildLibraryRows("albums", sources, "", labels)).toHaveLength(1);
    expect(buildLibraryRows("all", sources, "", labels)).toHaveLength(7);
  });

  it("flags synced playlists and labels them with the synced subtitle", () => {
    const rows = buildLibraryRows("playlists", sources, "", labels);
    expect(rows[0].system).toBeFalsy();
    expect(rows[1].system).toBeTruthy();
    expect(rows[1].subtitle).toBe("Playlist • Synced");
    // Rows cached before `synced` existed fall back to a non-manual source_kind.
    expect(rows[3].system).toBeTruthy();
  });

  it("draws the purple heart for the liked mirror", () => {
    const rows = buildLibraryRows("playlists", sources, "", labels);
    expect(rows[2].artwork.kind).toBe("likedHeart");
  });

  // Routes are Href objects with RAW params: the router does the encoding.
  // O pathname e NU (sem prefixo de grupo) de proposito: com uma stack por
  // tab a rota existe tres vezes e a forma nua e a que aterra na tab focada.
  it("routes artists by slug and falls back to the plain name", () => {
    const rows = buildLibraryRows("artists", sources, "", labels);
    expect(rows[0].route).toEqual({
      pathname: "/artist/[artist]",
      params: { artist: "xutos-pontapes" },
    });
    expect(rows[1].route).toEqual({
      pathname: "/artist/[artist]",
      params: { artist: "Rui Veloso" },
    });
    expect(rows[0].circular).toBeTruthy();
  });

  it("filters locally on name or subtitle, case-insensitively", () => {
    expect(buildLibraryRows("all", sources, "veloso", labels)).toHaveLength(1);
    // Subtitle match: the album row carries its artist in the subtitle.
    const byArtist = buildLibraryRows("albums", sources, "xutos", labels);
    expect(byArtist).toHaveLength(1);
    expect(byArtist[0].name).toBe("Circo de Feras");
    expect(buildLibraryRows("all", sources, "nothing here", labels)).toHaveLength(0);
  });
});

describe("likedLibraryRow", () => {
  it("is pinned, heart-tiled and routes to the liked screen", () => {
    const row = likedLibraryRow("Liked Songs", "Playlist");
    expect(row.pinned).toBeTruthy();
    expect(row.artwork.kind).toBe("likedHeart");
    expect(row.route).toBe("/liked");
    expect(row.subtitle).toBe("Playlist");
  });
});

describe("rowMatchesSearch", () => {
  const row = likedLibraryRow("Liked Songs", "Playlist");

  it("passes everything on empty or blank search", () => {
    expect(rowMatchesSearch(row, "")).toBe(true);
    expect(rowMatchesSearch(row, "   ")).toBe(true);
  });

  it("matches name or subtitle, case-insensitively", () => {
    expect(rowMatchesSearch(row, "liKed")).toBe(true);
    expect(rowMatchesSearch(row, "PLAY")).toBe(true);
    expect(rowMatchesSearch(row, "beatles")).toBe(false);
  });
});

describe("accent-insensitive library filter", () => {
  it("finds Paião with 'paiao' and Ação with 'acao'", () => {
    const rows = buildLibraryRows(
      "all",
      { playlists: [playlist(1, "Carlos Paião"), playlist(2, "Ação")], artists: [], albums: [] },
      "paiao",
      labels,
    );
    expect(rows.map((r) => r.name)).toEqual(["Carlos Paião"]);
    expect(
      buildLibraryRows(
        "playlists",
        { playlists: [playlist(2, "Ação")], artists: [], albums: [] },
        "ACAO",
        labels,
      ),
    ).toHaveLength(1);
  });
});

describe("Descarregadas filter", () => {
  const withDates: LibrarySources = {
    playlists: [playlist(1, "Road trip"), playlist(2, "Offline mix")],
    artists: [artist(10, "Xutos & Pontapes", "xutos-pontapes"), artist(11, "Rui Veloso")],
    albums: [
      { name: "Circo de Feras", artist: "Xutos", artist_slug: "xutos-pontapes", artwork_media_id: null },
      album("Playback", "Rui Veloso"),
    ],
  };
  const downloaded = new Set(["2", "album:xutos-pontapes:circo de feras", "artist:xutos-pontapes"]);
  const options = { isOffline: (key: string) => downloaded.has(key) };
  const dlLabels = { ...labels, downloaded: "Downloaded" };

  it("keeps only what is on the device, across playlists, albums and artists", () => {
    const rows = buildLibraryRows("downloaded", withDates, "", dlLabels, options);
    expect(rows.map((r) => r.name).sort()).toEqual([
      "Circo de Feras",
      "Offline mix",
      "Xutos & Pontapes",
    ]);
    expect(rows.every((r) => r.downloaded)).toBe(true);
  });

  it("is empty when nothing is downloaded or the downloads layer is not installed", () => {
    expect(buildLibraryRows("downloaded", withDates, "", dlLabels, { isOffline: () => false })).toEqual([]);
    expect(buildLibraryRows("downloaded", withDates, "", dlLabels)).toEqual([]);
  });

  it("says Downloaded in the second line on the other pills too", () => {
    const rows = buildLibraryRows("playlists", withDates, "", dlLabels, options);
    expect(rows.find((r) => r.name === "Offline mix")?.subtitle).toBe("Playlist • Downloaded");
    expect(rows.find((r) => r.name === "Road trip")?.subtitle).toBe("Playlist");
  });

  it("combines with the text filter", () => {
    const rows = buildLibraryRows("downloaded", withDates, "circo", dlLabels, options);
    expect(rows.map((r) => r.name)).toEqual(["Circo de Feras"]);
  });
});

describe("sortLibraryRows", () => {
  const dated: LibrarySources = {
    playlists: [
      playlist(1, "b list", { created_at: "2026-01-01T00:00:00Z" }),
      playlist(2, "A list", { created_at: "2026-06-01T00:00:00Z" }),
      playlist(3, "c list", { created_at: "2026-03-01T00:00:00Z" }),
    ],
    artists: [],
    albums: [],
  };
  const base = () => buildLibraryRows("playlists", dated, "", labels);
  const recent = (key: string, at: number): RecentCollection => ({
    kind: "playlist",
    key,
    title: "",
    artworkNodeId: null,
    at,
  });

  it("keeps the server order by default", () => {
    expect(sortLibraryRows(base(), "default").map((r) => r.name)).toEqual([
      "b list",
      "A list",
      "c list",
    ]);
  });

  it("sorts A-Z ignoring case", () => {
    expect(sortLibraryRows(base(), "name").map((r) => r.name)).toEqual([
      "A list",
      "b list",
      "c list",
    ]);
  });

  it("sorts by creation, newest first", () => {
    expect(sortLibraryRows(base(), "added").map((r) => r.name)).toEqual([
      "A list",
      "c list",
      "b list",
    ]);
  });

  it("puts the last played first and leaves the unplayed in their order", () => {
    const rows = sortLibraryRows(base(), "recent", [recent("3", 200), recent("1", 100)]);
    expect(rows.map((r) => r.name)).toEqual(["c list", "b list", "A list"]);
  });

  it("matches album recents by segment and name", () => {
    const albums = buildLibraryRows(
      "albums",
      {
        playlists: [],
        artists: [],
        albums: [
          album("Alpha", "Ann"),
          { name: "Beta", artist: "Bob", artist_slug: "bob", artwork_media_id: null },
        ],
      },
      "",
      labels,
    );
    const rows = sortLibraryRows(albums, "recent", [
      { kind: "album", key: "bob::Beta", title: "", artworkNodeId: null, at: 5 },
    ]);
    expect(rows.map((r) => r.name)).toEqual(["Beta", "Alpha"]);
  });

  it("does not offer an order with no data behind it", () => {
    expect(sortsFor("albums")).not.toContain("added");
    expect(sortsFor("artists")).not.toContain("recent");
    expect(effectiveSort("albums", "added")).toBe("default");
    expect(effectiveSort("playlists", "added")).toBe("added");
  });
});

it("lists only complete downloads and refreshes the library once per completion, not once per file", () => {
  const members = new Map([
    ["1", ["10", "20", "30"]],
    ["2", ["10"]],
    ["3", []],
  ]);
  let changed = 0;
  let reads = 0;
  const downloaded = new Set(["10"]);
  let notify: () => void = () => {};
  const store = completedStore(
    () => { reads++; return members; },
    (id) => downloaded.has(id),
    (cb) => { notify = cb; return () => {}; },
  );
  const off = store.subscribe(() => { changed++; });
  const result = () => buildLibraryRows("downloaded", sources, "", labels, {
    isOffline: (key) => store.read().has(key),
  }).map((row) => row.key);
  expect(result()).toEqual(["playlist-2"]);
  expect(changed).toBe(1);
  downloaded.add("20");
  notify();
  expect(changed).toBe(1);
  downloaded.add("30");
  notify();
  expect(changed).toBe(2);
  expect(result()).toEqual(["playlist-1", "playlist-2"]);
  downloaded.delete("10");
  notify();
  expect(result()).toEqual([]);
  expect(reads).toBe(1);
  off();
});

it("filters the sorted index with the same matching and row identities", () => {
  const rows = [likedLibraryRow("João", "Fado"), likedLibraryRow("Pão", "Paião")];
  const index = indexLibraryRows(rows);
  for (const q of ["", "  ", "PÁ", "paiao", "joao fado", "Fado", "ão"]) {
    expect(filterLibraryRows(index, q)).toEqual(rows.filter(row => rowMatchesSearch(row, q)));
  }
  expect(filterLibraryRows(index, "paiao")[0]).toBe(rows[1]);
});
