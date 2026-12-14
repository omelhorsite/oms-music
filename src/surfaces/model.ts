/**
 * Superfícies do iOS: o que a app entrega à Live Activity da Jam, aos widgets
 * e ao CarPlay. Tudo puro (sem nativo, sem stores), para correr no bun.
 *
 * As formas aqui têm de bater certo com o Swift de modules/oms-surfaces:
 *  - JamActivityPayload  -> OmsJamActivityAttributes (+ ContentState);
 *  - NowPlayingSnapshot  -> OmsWidgetSnapshot;
 *  - CarPlayTab          -> OmsCarPlayTab.
 */
import { artistNamesLine, formatArtistsFull } from "@/domain/format";
import type { Jam, JamState } from "@/domain/jam";
import type { Song } from "@/domain/song";
import type { UserId } from "@/domain/ids";
import type { SurfaceLabels } from "./labels";

// ---------------------------------------------------------------------------
// Live Activity da Jam
// ---------------------------------------------------------------------------

/** Fixos durante toda a Live Activity (ActivityAttributes). */
export interface JamActivityAttributes {
  jamId: string;
  hostName: string;
  isHost: boolean;
  /** "Jam de Ana": já traduzido, o Swift não tem os catálogos. */
  title: string;
  nextLabel: string;
  pausedLabel: string;
}

/** Muda ao longo da Jam (ActivityAttributes.ContentState). */
export interface JamActivityState {
  songTitle: string;
  songArtist: string;
  paused: boolean;
  /**
   * Instante (epoch ms) em que a música estaria no segundo 0, se tocasse sem
   * paragens. A barra anda sozinha a partir daqui (ProgressView com
   * timerInterval), sem a app mandar uma actualização por segundo.
   */
  startedAtMs: number;
  /** Posição congelada, para quando está em pausa. */
  elapsed: number;
  duration: number;
  nextTitle: string | null;
  nextArtist: string | null;
  /** "3 pessoas". */
  membersLine: string;
  /** "2/3 votos para saltar", ou null sem votação a decorrer. */
  skipLine: string | null;
}

export interface JamActivityPayload {
  attributes: JamActivityAttributes;
  state: JamActivityState;
}

/** O que o anfitrião ouve, quando o servidor ainda não mandou o estado. */
export interface LocalPlayback {
  song: Song | null;
  position: number;
  duration: number;
  playing: boolean;
}

export interface JamSurfaceInput {
  jam: Jam | null;
  state: JamState | null;
  myUserId: UserId | null;
  skipVotes: { count: number; needed: number } | null;
  /** Pausa local de quem segue: o som parou aqui, mesmo que a Jam continue. */
  localPaused: boolean;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

export const jamHostName = (jam: Jam): string => {
  const host = jam.members.find((m) => m.is_host) ?? jam.members.find((m) => m.id === jam.host_id);
  return host?.name?.trim() || (host?.handle ? `@${host.handle}` : "") || "Jam";
};

/**
 * A Live Activity da Jam, ou null quando não há Jam (ou ainda não há música).
 * `nowMs` entra de fora para os testes poderem fixar o relógio.
 */
export const buildJamActivity = (
  input: JamSurfaceInput,
  local: LocalPlayback,
  labels: SurfaceLabels,
  nowMs: number,
): JamActivityPayload | null => {
  const { jam, state } = input;
  if (!jam || jam.ended_at) return null;
  const isHost = !!input.myUserId && jam.host_id === input.myUserId;

  let songTitle: string;
  let songArtist: string;
  let duration: number;
  let elapsed: number;
  let paused: boolean;

  if (state?.song) {
    songTitle = state.song.title;
    songArtist = artistNamesLine(state.song.artist_names);
    duration = Math.max(0, state.song.duration || 0);
    paused = state.paused || (!isHost && input.localPaused);
    const drift = state.paused ? 0 : Math.max(0, (nowMs - state.server_time) / 1000);
    elapsed = state.position + drift;
  } else if (isHost && local.song) {
    // O anfitrião toca pelo motor normal: enquanto o primeiro estado do
    // servidor não chega, o que ele ouve é a verdade.
    songTitle = local.song.title;
    songArtist = formatArtistsFull(local.song);
    duration = Math.max(0, local.duration || local.song.duration || 0);
    paused = !local.playing;
    elapsed = local.position;
  } else {
    return null;
  }

  elapsed = duration > 0 ? clamp(elapsed, 0, duration) : Math.max(0, elapsed);
  const next = state?.upcoming?.[0] ?? null;
  const hostName = jamHostName(jam);
  const members = jam.members.length;

  return {
    attributes: {
      jamId: String(jam.id),
      hostName,
      isHost,
      title: labels.jamOf(hostName),
      nextLabel: labels.next,
      pausedLabel: labels.paused,
    },
    state: {
      songTitle,
      songArtist,
      paused,
      startedAtMs: Math.round(nowMs - elapsed * 1000),
      elapsed: Math.round(elapsed * 10) / 10,
      duration,
      nextTitle: next?.title ?? null,
      nextArtist: next ? artistNamesLine(next.artist_names) || null : null,
      membersLine: labels.people(members),
      skipLine:
        input.skipVotes && input.skipVotes.count > 0
          ? labels.skipVotes(input.skipVotes.count, input.skipVotes.needed)
          : null,
    },
  };
};

/** Tolerância do relógio: abaixo disto a barra já está certa, não se manda nada. */
const ANCHOR_TOLERANCE_MS = 2_500;

/**
 * Duas actualizações são iguais se só o arranque da música andou um pouco
 * (relógio do servidor, ticks). Cada update gasta orçamento do ActivityKit,
 * por isso só se manda o que o utilizador veria mudar.
 */
export const sameJamActivityState = (a: JamActivityState | null, b: JamActivityState | null): boolean => {
  if (a === b) return true;
  if (!a || !b) return false;
  if (
    a.songTitle !== b.songTitle ||
    a.songArtist !== b.songArtist ||
    a.paused !== b.paused ||
    a.duration !== b.duration ||
    a.nextTitle !== b.nextTitle ||
    a.nextArtist !== b.nextArtist ||
    a.membersLine !== b.membersLine ||
    a.skipLine !== b.skipLine
  ) {
    return false;
  }
  if (a.paused) return Math.abs(a.elapsed - b.elapsed) * 1000 < ANCHOR_TOLERANCE_MS;
  return Math.abs(a.startedAtMs - b.startedAtMs) < ANCHOR_TOLERANCE_MS;
};

export const sameJamActivityAttributes = (
  a: JamActivityAttributes | null,
  b: JamActivityAttributes | null,
): boolean =>
  !!a &&
  !!b &&
  a.jamId === b.jamId &&
  a.hostName === b.hostName &&
  a.isHost === b.isHost &&
  a.title === b.title &&
  a.nextLabel === b.nextLabel &&
  a.pausedLabel === b.pausedLabel;

// ---------------------------------------------------------------------------
// Widgets
// ---------------------------------------------------------------------------

export interface NowPlayingSnapshot {
  /** Vazio quando nada toca (o widget mostra a última que tocou). */
  songId: string | null;
  title: string;
  artist: string;
  album: string;
  /** file:// da capa descarregada, ou o URL da capa. O nativo copia-a para o App Group. */
  artworkUrl: string | null;
  playing: boolean;
  /** "Jam de Ana · 3 pessoas" enquanto se está numa Jam. */
  jamLine: string | null;
  /** Etiquetas já traduzidas. */
  statusLabel: string;
  emptyLabel: string;
  updatedAtMs: number;
}

export interface WidgetInput {
  song: Song | null;
  playing: boolean;
  jam: JamSurfaceInput;
  artworkFor: (song: Song) => string | null;
}

export const buildNowPlayingSnapshot = (
  input: WidgetInput,
  labels: SurfaceLabels,
  nowMs: number,
): NowPlayingSnapshot => {
  const { jam, state } = input.jam;
  const following = !!jam && !!input.jam.myUserId && jam.host_id !== input.jam.myUserId;
  const jamLine = jam && !jam.ended_at ? `${labels.jamOf(jamHostName(jam))} · ${labels.people(jam.members.length)}` : null;
  const empty = {
    songId: null,
    title: "",
    artist: "",
    album: "",
    artworkUrl: null,
    playing: false,
    jamLine,
    statusLabel: labels.nothingPlaying,
    emptyLabel: labels.nothingPlaying,
    updatedAtMs: nowMs,
  };

  // Quem segue uma Jam ouve o segundo leitor, não o motor: o widget mostra
  // a música da Jam.
  if (following && state?.song) {
    const playing = !state.paused && !input.jam.localPaused;
    return {
      ...empty,
      songId: String(state.song.id),
      title: state.song.title,
      artist: artistNamesLine(state.song.artist_names),
      album: state.song.album ?? "",
      artworkUrl: state.song.artwork_url,
      playing,
      statusLabel: playing ? labels.nowPlaying : labels.paused,
    };
  }
  const song = input.song;
  if (!song) return empty;
  return {
    ...empty,
    songId: String(song.id),
    title: song.title,
    artist: formatArtistsFull(song),
    album: song.album ?? "",
    artworkUrl: input.artworkFor(song),
    playing: input.playing,
    statusLabel: input.playing ? labels.nowPlaying : labels.paused,
  };
};

/** Igual tirando a hora: escrever no App Group e recarregar widgets tem custo. */
export const sameSnapshot = (a: NowPlayingSnapshot | null, b: NowPlayingSnapshot): boolean =>
  !!a &&
  a.songId === b.songId &&
  a.title === b.title &&
  a.artist === b.artist &&
  a.album === b.album &&
  a.artworkUrl === b.artworkUrl &&
  a.playing === b.playing &&
  a.jamLine === b.jamLine &&
  a.statusLabel === b.statusLabel &&
  a.emptyLabel === b.emptyLabel;

// ---------------------------------------------------------------------------
// CarPlay
// ---------------------------------------------------------------------------

export interface CarPlayItem {
  /** Único dentro da lista; volta no evento de selecção. */
  id: string;
  title: string;
  subtitle: string | null;
  artworkUrl: string | null;
  /** Mostra o indicador de "a tocar" do CarPlay. */
  playing: boolean;
  /** Abre outra lista (playlist) em vez de tocar. */
  browsable: boolean;
}

export interface CarPlaySection {
  header: string | null;
  items: CarPlayItem[];
}

export interface CarPlayTab {
  /** "queue" | "liked" | "playlists" | "playlist:<id>". */
  id: string;
  title: string;
  /** SF Symbol do separador. */
  systemImage: string;
  emptyText: string;
  sections: CarPlaySection[];
}

/** O CarPlay limita o tamanho das listas; acima disto o sistema corta. */
export const CARPLAY_MAX_ITEMS = 100;

export const songItem = (
  song: Song,
  id: string,
  artworkFor: (song: Song) => string | null,
  playing = false,
): CarPlayItem => ({
  id,
  title: song.title,
  subtitle: formatArtistsFull(song) || song.album || null,
  artworkUrl: artworkFor(song),
  playing,
  browsable: false,
});

export interface QueueInput {
  queue: readonly Song[];
  queueOrder: readonly number[];
  queueIndex: number;
  playing: boolean;
}

/**
 * A fila na ordem que se vê (queueOrder), a partir da música actual. O id é
 * o índice visível, que é o que transport.setQueueIndex recebe.
 */
export const buildQueueTab = (
  input: QueueInput,
  jam: JamSurfaceInput,
  labels: SurfaceLabels,
  artworkFor: (song: Song) => string | null,
): CarPlayTab => {
  const sections: CarPlaySection[] = [];
  const following = !!jam.jam && !!jam.myUserId && jam.jam.host_id !== jam.myUserId;
  if (jam.jam && !jam.jam.ended_at) {
    const song = jam.state?.song;
    const header = `${labels.jamOf(jamHostName(jam.jam))} · ${labels.people(jam.jam.members.length)}`;
    const items: CarPlayItem[] = [];
    if (following && song) {
      items.push({
        id: "jam:current",
        title: song.title,
        subtitle: artistNamesLine(song.artist_names) || labels.jamFollowing,
        artworkUrl: song.artwork_url,
        playing: !jam.state?.paused && !jam.localPaused,
        browsable: false,
      });
    }
    for (const [i, up] of (jam.state?.upcoming ?? []).slice(0, 20).entries()) {
      items.push({
        id: `jam:upcoming:${i}`,
        title: up.title,
        subtitle: artistNamesLine(up.artist_names) || null,
        artworkUrl: up.artwork_url,
        playing: false,
        browsable: false,
      });
    }
    if (items.length > 0) sections.push({ header, items });
  }

  if (!following) {
    const items: CarPlayItem[] = [];
    const start = Math.max(0, input.queueIndex);
    for (let visible = start; visible < input.queueOrder.length && items.length < CARPLAY_MAX_ITEMS; visible++) {
      const song = input.queue[input.queueOrder[visible] ?? -1];
      if (!song) continue;
      items.push(
        songItem(song, `queue:${visible}`, artworkFor, visible === input.queueIndex && input.playing),
      );
    }
    if (items.length > 0) sections.push({ header: null, items });
  }

  return {
    id: "queue",
    title: labels.queueTab,
    systemImage: "list.bullet",
    emptyText: labels.queueEmpty,
    sections,
  };
};

export const buildSongsTab = (
  id: string,
  title: string,
  systemImage: string,
  emptyText: string,
  songs: readonly Song[],
  currentSongId: string | null,
  playing: boolean,
  artworkFor: (song: Song) => string | null,
): CarPlayTab => ({
  id,
  title,
  systemImage,
  emptyText,
  sections:
    songs.length === 0
      ? []
      : [
          {
            header: null,
            items: songs
              .slice(0, CARPLAY_MAX_ITEMS)
              .map((song, i) =>
                songItem(song, `${id}:${i}`, artworkFor, playing && String(song.id) === currentSongId),
              ),
          },
        ],
});

export interface PlaylistRow {
  id: string;
  name: string;
  artworkUrl: string | null;
}

export const buildPlaylistsTab = (playlists: readonly PlaylistRow[], labels: SurfaceLabels): CarPlayTab => ({
  id: "playlists",
  title: labels.playlistsTab,
  systemImage: "music.note.list",
  emptyText: labels.playlistsEmpty,
  sections:
    playlists.length === 0
      ? []
      : [
          {
            header: null,
            items: playlists.slice(0, CARPLAY_MAX_ITEMS).map((p) => ({
              id: `playlist:${p.id}`,
              title: p.name,
              subtitle: null,
              artworkUrl: p.artworkUrl,
              playing: false,
              browsable: true,
            })),
          },
        ],
});

/** O que um toque no CarPlay pede, a partir do id do item. */
export type CarPlayIntent =
  | { kind: "queueIndex"; visibleIndex: number }
  | { kind: "playList"; listId: string; index: number }
  | { kind: "openPlaylist"; playlistId: string }
  | { kind: "nowPlaying" }
  | { kind: "none" };

export const parseCarPlayItem = (itemId: string): CarPlayIntent => {
  if (itemId === "jam:current" || itemId.startsWith("jam:upcoming:")) return { kind: "nowPlaying" };
  const queue = /^queue:(\d+)$/.exec(itemId);
  if (queue) return { kind: "queueIndex", visibleIndex: Number(queue[1]) };
  const playlist = /^playlist:([^:]+)$/.exec(itemId);
  if (playlist) return { kind: "openPlaylist", playlistId: playlist[1]! };
  const song = /^(.+):(\d+)$/.exec(itemId);
  if (song) return { kind: "playList", listId: song[1]!, index: Number(song[2]) };
  return { kind: "none" };
};
