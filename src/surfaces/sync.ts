/**
 * Liga as superfícies do iOS (modules/oms-surfaces) às stores da app:
 *
 *  - Live Activity da Jam: arranca ao entrar numa Jam, acompanha a música, a
 *    pausa, os membros e a votação para saltar, e termina ao sair;
 *  - widget "A tocar": snapshot no App Group a cada mudança de música ou de
 *    estado;
 *  - CarPlay: Fila, Gostos e Playlists; tocar num item toca pela transport
 *    (o mesmo caminho do ecrã, por isso respeita controlar outro aparelho).
 *
 * Arranca e pára com o layout raiz (src/app/_layout.tsx), não no boot/wireup:
 * tem paragem e só faz sentido com a árvore da app montada (não na janela do
 * mini-player).
 *
 * Cada parte só arranca se a build a tem (capabilities() do nativo, que lê o
 * que o plugin gerou). Fora do iOS, ou sem o módulo, nada disto corre.
 */
import { AppState, Platform } from "react-native";
import { getOmsSurfaces, type OmsSurfaces } from "../../modules/oms-surfaces";
import { imageUrl } from "@/api/mediaUrl";
import { listLiked } from "@/api/queries/likedSongs";
import { accountKey, onAccountChange } from "@/lib/accountScope";
import { listPlaylists } from "@/api/queries/playlists";
import { listPlaylistSongsPage } from "@/api/queries/playlistSongs";
import { getTransport } from "@/contracts/transport";
import type { QueueContext } from "@/domain/playback";
import type { Playlist, PlaylistSong } from "@/domain/playlist";
import type { Song } from "@/domain/song";
import { getLocale, subscribeLocale } from "@/i18n";
import { jamStore, type JamStoreState } from "@/jam/store";
import { buildLockScreenMetadata } from "@/player/lockScreen";
import { playerStore, type PlayerStoreState } from "@/player/store";
import { surfaceLabels } from "./labels";
import {
  buildJamActivity,
  buildNowPlayingSnapshot,
  buildPlaylistsTab,
  buildQueueTab,
  buildSongsTab,
  parseCarPlayItem,
  sameJamActivityAttributes,
  sameJamActivityState,
  sameSnapshot,
  type CarPlayTab,
  type JamActivityPayload,
  type JamSurfaceInput,
  type NowPlayingSnapshot,
  type PlaylistRow,
} from "./model";

type Stop = () => void;
const noop: Stop = () => {};

const labels = () => surfaceLabels(getLocale());

const jamInput = (s: JamStoreState): JamSurfaceInput => ({
  jam: s.jam,
  state: s.state,
  myUserId: s.myUserId,
  skipVotes: s.skipVotes,
  localPaused: s.localPaused,
});

/** Capa local (descarregada) se houver, senão o URL autenticado. */
const artworkFor = (song: Song): string | null => {
  try {
    return buildLockScreenMetadata(song).artworkUrl ?? null;
  } catch {
    return null;
  }
};

/** Junta várias fontes de mudança num só disparo adiado. */
const debounced = (fn: () => void, ms: number) => {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const run = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn();
    }, ms);
  };
  run.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  return run;
};

/** Só dispara quando muda algo que o seletor devolve (comparação rasa). */
const watchPlayer = (pick: (s: PlayerStoreState) => unknown[], cb: () => void): Stop => {
  let prev = pick(playerStore.getState());
  return playerStore.subscribe((s) => {
    const next = pick(s);
    if (next.length === prev.length && next.every((v, i) => Object.is(v, prev[i]))) return;
    prev = next;
    cb();
  });
};

/**
 * A Jam sem a posição de quem segue: `followerPosition` muda 4 vezes por
 * segundo e reiniciava os adiamentos sem nunca os deixar disparar.
 */
const watchJam = (cb: () => void): Stop => {
  const pick = (s: JamStoreState) => [s.jam, s.state, s.myUserId, s.skipVotes, s.localPaused];
  let prev = pick(jamStore.getState());
  return jamStore.subscribe((s) => {
    const next = pick(s);
    if (next.every((v, i) => Object.is(v, prev[i]))) return;
    prev = next;
    cb();
  });
};

// ---------------------------------------------------------------------------
// Live Activity da Jam
// ---------------------------------------------------------------------------

const startJamActivity = (native: OmsSurfaces): Stop => {
  let shown: JamActivityPayload | null = null;
  let busy = false;
  let again = false;

  const sync = async (): Promise<void> => {
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    try {
      const player = playerStore.getState();
      const payload = buildJamActivity(
        jamInput(jamStore.getState()),
        {
          song: player.currentSong,
          position: player.position,
          duration: player.duration,
          playing: player.playing,
        },
        labels(),
        Date.now(),
      );
      if (!payload) {
        if (shown) {
          shown = null;
          await native.endJamActivities();
        }
        return;
      }
      if (
        shown &&
        sameJamActivityAttributes(shown.attributes, payload.attributes) &&
        sameJamActivityState(shown.state, payload.state)
      ) {
        return;
      }
      const ok = await native.startOrUpdateJamActivity(payload.attributes, payload.state);
      // Falhou (p.ex. pedido com a app em segundo plano): tenta de novo na
      // próxima mudança ou quando a app voltar à frente.
      shown = ok ? payload : null;
    } finally {
      busy = false;
      if (again) {
        again = false;
        void sync();
      }
    }
  };

  const schedule = debounced(() => void sync(), 300);
  // Uma actividade que ficou de uma sessão anterior (app morta a meio da
  // Jam) não tem quem a actualize: fecha-a se agora não há Jam.
  if (!jamStore.getState().jam) void native.endJamActivities();
  schedule();

  const stops: Stop[] = [
    watchJam(schedule),
    // O anfitrião ouve pelo motor: a música e a pausa dele vêm daqui.
    watchPlayer((s) => [s.currentSong?.id, s.playing], schedule),
    subscribeLocale(schedule),
  ];
  const appState = AppState.addEventListener("change", (state) => {
    if (state === "active") schedule();
  });
  return () => {
    schedule.cancel();
    stops.forEach((stop) => stop());
    appState.remove();
    if (shown) void native.endJamActivities();
    shown = null;
  };
};

// ---------------------------------------------------------------------------
// Widget "A tocar"
// ---------------------------------------------------------------------------

const startWidgets = (native: OmsSurfaces): Stop => {
  let written: NowPlayingSnapshot | null = null;
  const sync = () => {
    const player = playerStore.getState();
    const snapshot = buildNowPlayingSnapshot(
      {
        song: player.currentSong,
        playing: player.playing,
        jam: jamInput(jamStore.getState()),
        artworkFor,
      },
      labels(),
      Date.now(),
    );
    if (sameSnapshot(written, snapshot)) return;
    written = snapshot;
    void native.writeWidgetSnapshot(snapshot).then((ok) => {
      if (!ok && written === snapshot) written = null;
    });
  };
  const schedule = debounced(sync, 500);
  schedule();
  const stops: Stop[] = [
    watchPlayer((s) => [s.currentSong, s.playing], schedule),
    watchJam(schedule),
    subscribeLocale(schedule),
  ];
  return () => {
    schedule.cancel();
    stops.forEach((stop) => stop());
  };
};

// ---------------------------------------------------------------------------
// CarPlay
// ---------------------------------------------------------------------------

const LIKED_LIST = "liked";

const playlistRow = (p: Playlist): PlaylistRow => ({
  id: String(p.id),
  name: p.name,
  artworkUrl: p.artwork_media_id ? imageUrl(p.artwork_media_id) : null,
});

const startCarPlay = (native: OmsSurfaces): Stop => {
  let connected = native.isCarPlayConnected();
  let liked: Song[] | null = null;
  let playlists: Playlist[] | null = null;
  let generation = 0;
  /** Músicas das listas abertas no carro, pelo id da lista ("liked", "playlist:<id>"). */
  const lists = new Map<string, Song[]>();
  let loading = false;

  const tabs = (): CarPlayTab[] => {
    const l = labels();
    const player = playerStore.getState();
    const currentId = player.currentSong ? String(player.currentSong.id) : null;
    return [
      buildQueueTab(
        {
          queue: player.queue,
          queueOrder: player.queueOrder,
          queueIndex: player.queueIndex,
          playing: player.playing,
        },
        jamInput(jamStore.getState()),
        l,
        artworkFor,
      ),
      buildSongsTab(LIKED_LIST, l.likedTab, "heart.fill", l.likedEmpty, liked ?? [], currentId, player.playing, artworkFor),
      buildPlaylistsTab((playlists ?? []).map(playlistRow), l),
    ];
  };

  const push = debounced(() => {
    if (!connected || !accountKey("car")) return;
    if (liked) lists.set(LIKED_LIST, liked);
    native.setCarPlayTabs(tabs());
  }, 250);

  const loadLibrary = async (): Promise<void> => {
    if (loading || !accountKey("car")) return;
    const request = generation;
    loading = true;
    try {
      const [likedRows, playlistRows] = await Promise.allSettled([listLiked(), listPlaylists()]);
      if (request !== generation) return;
      if (likedRows.status === "fulfilled") liked = likedRows.value.map((row) => row.song);
      if (playlistRows.status === "fulfilled") playlists = playlistRows.value;
      push();
    } finally {
      if (request === generation) loading = false;
    }
  };

  const contextFor = (listId: string): QueueContext | null => {
    if (listId === LIKED_LIST) return { kind: "liked", key: "liked" };
    const playlist = /^playlist:(.+)$/.exec(listId);
    return playlist ? { kind: "playlist", key: playlist[1]! } : null;
  };

  const openPlaylist = async (playlistId: string, requestId: string): Promise<void> => {
    const l = labels();
    const request = generation;
    const listId = `playlist:${playlistId}`;
    const playlist = playlists?.find((p) => String(p.id) === playlistId);
    const name = playlist?.name ?? l.playlistsTab;
    try {
      const id = playlist?.id ?? (Number(playlistId) as Playlist["id"]);
      const rows = (await listPlaylistSongsPage(id, 1)) as PlaylistSong[];
      if (request !== generation) return;
      const songs = rows.map((row) => row.song).filter(Boolean);
      lists.set(listId, songs);
      const player = playerStore.getState();
      native.resolveCarPlayList(
        requestId,
        buildSongsTab(
          listId,
          name,
          "music.note.list",
          l.playlistEmpty,
          songs,
          player.currentSong ? String(player.currentSong.id) : null,
          player.playing,
          artworkFor,
        ),
      );
    } catch {
      if (request !== generation) return;
      native.resolveCarPlayList(requestId, {
        id: listId,
        title: name,
        systemImage: "music.note.list",
        emptyText: l.loadFailed,
        sections: [],
      } satisfies CarPlayTab);
    }
  };

  const stopAction = native.onCarPlayAction(({ itemId, requestId }) => {
    if (!connected || !accountKey("car")) return;
    const intent = parseCarPlayItem(itemId);
    switch (intent.kind) {
      case "queueIndex":
        getTransport().setQueueIndex(intent.visibleIndex);
        return;
      case "playList": {
        const songs = intent.listId === LIKED_LIST ? liked : lists.get(intent.listId);
        if (!songs || !songs[intent.index]) return;
        getTransport().setQueue(songs, intent.index, { shuffle: false, context: contextFor(intent.listId) });
        return;
      }
      case "openPlaylist":
        void openPlaylist(intent.playlistId, requestId);
        return;
      default:
        // "A tocar" da Jam: o nativo já mostra o ecrã A tocar.
        native.resolveCarPlayList(requestId, null);
    }
  });

  const stopConnection = native.onCarPlayConnection((isConnected) => {
    connected = isConnected;
    if (isConnected) {
      push();
      void loadLibrary();
    }
  });

  if (connected) {
    push();
    void loadLibrary();
  }

  const stops: Stop[] = [
    onAccountChange(() => {
      generation++;
      push.cancel();
      lists.clear();
      liked = playlists = null;
      loading = false;
      native.setCarPlayTabs([]);
      if (connected && accountKey("car")) { push(); void loadLibrary(); }
    }),
    watchPlayer((s) => [s.queue, s.queueOrder, s.queueIndex, s.currentSong, s.playing], push),
    watchJam(push),
    subscribeLocale(push),
  ];
  return () => {
    generation++;
    push.cancel();
    stopAction();
    stopConnection();
    stops.forEach((stop) => stop());
  };
};

// ---------------------------------------------------------------------------

let active: Stop | null = null;

/** Idempotente. Devolve a paragem (o layout chama-a ao desmontar). */
export const startIosSurfaces = (): Stop => {
  if (Platform.OS !== "ios") return noop;
  if (active) return active;
  const native = getOmsSurfaces();
  if (!native) return noop;
  const caps = native.capabilities();
  const stops: Stop[] = [];
  if (caps.liveActivities) stops.push(startJamActivity(native));
  if (caps.widgets) stops.push(startWidgets(native));
  if (caps.carPlay) stops.push(startCarPlay(native));
  const stop: Stop = () => {
    stops.forEach((s) => s());
    if (active === stop) active = null;
  };
  active = stop;
  return stop;
};
