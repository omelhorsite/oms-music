import { describe, expect, test } from "bun:test";
import type { JamId, UserId } from "@/domain/ids";
import type { Jam, JamState } from "@/domain/jam";
import { makeSong } from "@/player/__tests__/fakes";
import { surfaceLabels } from "../labels";
import {
  buildJamActivity,
  buildNowPlayingSnapshot,
  buildPlaylistsTab,
  buildQueueTab,
  buildSongsTab,
  CARPLAY_MAX_ITEMS,
  parseCarPlayItem,
  sameJamActivityState,
  sameSnapshot,
  type JamSurfaceInput,
} from "../model";

/** toMatchObject sem depender dele (o shim de tipos do bun:test não o tem). */
const expectSubset = (actual: object, expected: Record<string, unknown>) =>
  expect(Object.fromEntries(Object.keys(expected).map((k) => [k, (actual as Record<string, unknown>)[k]]))).toEqual(
    expected,
  );

const pt = surfaceLabels("pt");
const HOST = "u-host" as UserId;
const ME = "u-me" as UserId;
const NOW = 1_800_000_000_000;

const jam = (overrides: Partial<Jam> = {}): Jam => ({
  id: 41 as JamId,
  host_id: HOST,
  queue_mode: "everyone",
  skip_mode: "majority",
  created_at: "2026-12-14T10:00:00Z",
  ended_at: null,
  members: [
    { id: HOST, handle: "ana", name: "Ana", is_host: true, joined_at: "" },
    { id: ME, handle: "eu", name: "Eu", is_host: false, joined_at: "" },
    { id: "u-3" as UserId, handle: "rui", name: "Rui", is_host: false, joined_at: "" },
  ],
  ...overrides,
});

const jamState = (overrides: Partial<JamState> = {}): JamState => ({
  song: {
    id: "s-1",
    title: "Canção",
    album: "Disco",
    duration: 200,
    owner_id: HOST,
    artist_names: "Ana, Rui",
    artwork_url: "https://cdn/art.jpg",
    audio_url: "https://cdn/a.mp3",
  },
  position: 50,
  paused: false,
  upcoming: [
    {
      id: "s-2",
      title: "Seguinte",
      duration: 180,
      artist_names: ["Zé"],
      artwork_url: null,
      proposer: null,
    },
  ],
  server_time: NOW - 10_000,
  ...overrides,
});

const input = (overrides: Partial<JamSurfaceInput> = {}): JamSurfaceInput => ({
  jam: jam(),
  state: jamState(),
  myUserId: ME,
  skipVotes: null,
  localPaused: false,
  ...overrides,
});

const idle = { song: null, position: 0, duration: 0, playing: false };
const art = () => "file:///art.jpg";

describe("Live Activity da Jam", () => {
  test("sem Jam não há actividade", () => {
    expect(buildJamActivity(input({ jam: null }), idle, pt, NOW)).toBeNull();
    expect(buildJamActivity(input({ jam: jam({ ended_at: "x" }) }), idle, pt, NOW)).toBeNull();
  });

  test("quem segue vê a música da Jam com o relógio do servidor", () => {
    const payload = buildJamActivity(input(), idle, pt, NOW)!;
    expect(payload.attributes).toEqual({
      jamId: "41",
      hostName: "Ana",
      isHost: false,
      title: "Jam de Ana",
      nextLabel: "A seguir",
      pausedLabel: "Em pausa",
    });
    // 50 s no instante do servidor + 10 s que passaram desde então.
    expect(payload.state.elapsed).toBe(60);
    expect(payload.state.startedAtMs).toBe(NOW - 60_000);
    expectSubset(payload.state, {
      songTitle: "Canção",
      songArtist: "Ana, Rui",
      paused: false,
      duration: 200,
      nextTitle: "Seguinte",
      nextArtist: "Zé",
      membersLine: "3 pessoas",
      skipLine: null,
    });
  });

  test("pausa da Jam ou pausa local congelam a posição", () => {
    const paused = buildJamActivity(input({ state: jamState({ paused: true }) }), idle, pt, NOW)!;
    expect(paused.state.paused).toBe(true);
    expect(paused.state.elapsed).toBe(50);
    expect(buildJamActivity(input({ localPaused: true }), idle, pt, NOW)!.state.paused).toBe(true);
  });

  test("o anfitrião sem estado do servidor usa o que o motor toca", () => {
    const song = makeSong(7, { title: "Minha", duration: 120 });
    const payload = buildJamActivity(
      input({ myUserId: HOST, state: null }),
      { song, position: 30, duration: 120, playing: true },
      pt,
      NOW,
    )!;
    expect(payload.attributes.isHost).toBe(true);
    expectSubset(payload.state, { songTitle: "Minha", elapsed: 30, paused: false });
    // A pausa local de quem segue não se aplica ao anfitrião.
    const host = buildJamActivity(input({ myUserId: HOST, localPaused: true }), idle, pt, NOW)!;
    expect(host.state.paused).toBe(false);
  });

  test("a posição fica dentro da música e a votação aparece", () => {
    const late = buildJamActivity(input({ state: jamState({ server_time: NOW - 900_000 }) }), idle, pt, NOW)!;
    expect(late.state.elapsed).toBe(200);
    const votes = buildJamActivity(input({ skipVotes: { count: 2, needed: 3 } }), idle, pt, NOW)!;
    expect(votes.state.skipLine).toBe("2/3 votos para saltar");
  });

  test("só pequenas derivas do relógio não geram actualização", () => {
    const a = buildJamActivity(input(), idle, pt, NOW)!.state;
    expect(sameJamActivityState(a, { ...a, startedAtMs: a.startedAtMs + 1_000 })).toBe(true);
    expect(sameJamActivityState(a, { ...a, startedAtMs: a.startedAtMs + 5_000 })).toBe(false);
    expect(sameJamActivityState(a, { ...a, songTitle: "Outra" })).toBe(false);
    expect(sameJamActivityState(a, { ...a, paused: true })).toBe(false);
  });
});

describe("widget A tocar", () => {
  test("mostra o motor fora de Jam, com a capa local", () => {
    const song = makeSong(3, { title: "Tema", album: "Álbum" });
    const snap = buildNowPlayingSnapshot(
      { song, playing: true, jam: input({ jam: null, state: null }), artworkFor: art },
      pt,
      NOW,
    );
    expectSubset(snap, {
      songId: "3",
      title: "Tema",
      album: "Álbum",
      artworkUrl: "file:///art.jpg",
      playing: true,
      jamLine: null,
      statusLabel: "A tocar",
    });
  });

  test("quem segue uma Jam vê a música da Jam", () => {
    const snap = buildNowPlayingSnapshot(
      { song: makeSong(3), playing: false, jam: input(), artworkFor: art },
      pt,
      NOW,
    );
    expectSubset(snap, {
      songId: "s-1",
      title: "Canção",
      artworkUrl: "https://cdn/art.jpg",
      playing: true,
      jamLine: "Jam de Ana · 3 pessoas",
    });
  });

  test("nada a tocar e comparação sem a hora", () => {
    const empty = buildNowPlayingSnapshot(
      { song: null, playing: false, jam: input({ jam: null }), artworkFor: art },
      pt,
      NOW,
    );
    expectSubset(empty, { songId: null, statusLabel: "Nada a tocar" });
    expect(sameSnapshot(empty, { ...empty, updatedAtMs: NOW + 5 })).toBe(true);
    expect(sameSnapshot(empty, { ...empty, playing: true })).toBe(false);
    expect(sameSnapshot(null, empty)).toBe(false);
  });
});

describe("CarPlay", () => {
  const songs = [makeSong(1), makeSong(2), makeSong(3)];

  test("a fila segue a ordem visível a partir da actual", () => {
    const tab = buildQueueTab(
      { queue: songs, queueOrder: [2, 0, 1], queueIndex: 1, playing: true },
      input({ jam: null, state: null }),
      pt,
      art,
    );
    expect(tab.id).toBe("queue");
    const items = tab.sections[0]!.items;
    expect(items.map((i) => i.id)).toEqual(["queue:1", "queue:2"]);
    expect(items.map((i) => i.title)).toEqual([songs[0]!.title, songs[1]!.title]);
    expect(items[0]!.playing).toBe(true);
    expect(items[1]!.playing).toBe(false);
  });

  test("numa Jam a fila mostra a Jam; quem segue não vê a sua fila", () => {
    const following = buildQueueTab(
      { queue: songs, queueOrder: [0, 1, 2], queueIndex: 0, playing: false },
      input(),
      pt,
      art,
    );
    expect(following.sections).toHaveLength(1);
    expect(following.sections[0]!.header).toBe("Jam de Ana · 3 pessoas");
    expect(following.sections[0]!.items.map((i) => i.id)).toEqual(["jam:current", "jam:upcoming:0"]);

    const hosting = buildQueueTab(
      { queue: songs, queueOrder: [0, 1, 2], queueIndex: 0, playing: true },
      input({ myUserId: HOST }),
      pt,
      art,
    );
    expect(hosting.sections.map((s) => s.items.length)).toEqual([1, 3]);
  });

  test("listas limitadas e playlists navegáveis", () => {
    const many = Array.from({ length: CARPLAY_MAX_ITEMS + 20 }, (_, i) => makeSong(i + 1));
    const liked = buildSongsTab("liked", "Gostos", "heart.fill", "vazio", many, "2", true, art);
    expect(liked.sections[0]!.items).toHaveLength(CARPLAY_MAX_ITEMS);
    expect(liked.sections[0]!.items[1]!.playing).toBe(true);
    expect(buildSongsTab("liked", "Gostos", "heart.fill", "vazio", [], null, false, art).sections).toEqual([]);

    const playlists = buildPlaylistsTab([{ id: "9", name: "Viagem", artworkUrl: null }], pt);
    expectSubset(playlists.sections[0]!.items[0], { id: "playlist:9", browsable: true });
  });

  test("o id de cada item diz o que tocar", () => {
    expect(parseCarPlayItem("queue:4")).toEqual({ kind: "queueIndex", visibleIndex: 4 });
    expect(parseCarPlayItem("liked:12")).toEqual({ kind: "playList", listId: "liked", index: 12 });
    expect(parseCarPlayItem("playlist:9")).toEqual({ kind: "openPlaylist", playlistId: "9" });
    expect(parseCarPlayItem("playlist:9:3")).toEqual({ kind: "playList", listId: "playlist:9", index: 3 });
    expect(parseCarPlayItem("jam:current")).toEqual({ kind: "nowPlaying" });
    expect(parseCarPlayItem("jam:upcoming:0")).toEqual({ kind: "nowPlaying" });
    expect(parseCarPlayItem("lixo")).toEqual({ kind: "none" });
  });

  test("todas as línguas têm as etiquetas", () => {
    for (const locale of ["pt", "en", "lv"] as const) {
      const labels = surfaceLabels(locale);
      expect(labels.jamOf("X")).toContain("X");
      expect(labels.people(2)).toContain("2");
    }
  });
});
