/**
 * Player subsystem wiring, imported by boot/wireup.ts (WP12). Creates the
 * engine singleton over the real expo-audio adapter, registers it as the
 * base transport (contracts/transport), configures the audio session
 * (playback category, background, doNotMix - required for lock screen
 * association), keeps the lock screen fed on every song / play-state /
 * metadata change, wires the oms-native next/previous lock-screen commands
 * into the transport seam (FR-63), installs the native stem mixer behind the
 * custom-blend seam (FR-69 / FR-70), and registers the logout wipe
 * (FR-10 / DESIGN 5.3) next to the cable's, the jam manager's and the download
 * scheduler's.
 */
import { setAudioModeAsync } from "expo-audio";
import { registerLogoutTask } from "@/auth/session";
import { setStemMixer } from "@/contracts/stemMixer";
import { setBaseTransport, type TransportActions } from "@/contracts/transport";
import { oms } from "@/api/oms";
import { rememberPlay, registerPlayHistory } from "./playHistory";
import type { Song } from "@/domain/song";
import { noteSongPlayed } from "@/lib/playContext";
import { PlayerEngineImpl } from "./engine";
import { createExpoAudioAdapter } from "./expoAudioAdapter";
import { createListenerSettingsPersistence } from "./persistence";
import { publishLockScreen, routeRemoteCommand, setRemoteTrackRouter } from "./lockScreen";
import { isCasting } from "@/cast/store";
import { jamStore } from "@/jam/store";
import { djStore } from "@/features/dj/station";
import { interruptedQueues, rememberQueue } from "./interrupted";
import { playerStore } from "./store";
import type { AudioAdapter } from "./types";
import {
  createRemoteTrackRouter,
  getNativeStemMixer,
  getRemoteTrackCommands,
} from "../../modules/oms-native";

let engine: PlayerEngineImpl | null = null;

const localSession = () => !isCasting() && !jamStore.getState().jam && !djStore.getState().active;

const engineTransport = (e: PlayerEngineImpl): TransportActions => ({
  play: () => e.play(),
  pause: () => e.pause(),
  toggle: () => e.toggle(),
  next: () => e.next(),
  previous: () => e.previous(),
  seek: (seconds) => e.seek(seconds),
  setVolume: (volume) => e.setVolume(volume),
  setRate: (rate) => e.setRate(rate),
  setPlaybackMode: (mode) => e.setPlaybackMode(mode),
  setEqBand: (band, db) => e.setEqBand(band, db),
  setEqEnabled: (on) => e.setEqEnabled(on),
  setVocalVolume: (volume) => e.setVocalVolume(volume),
  setInstrumentalVolume: (volume) => e.setInstrumentalVolume(volume),
  setLoopMode: (mode) => e.setLoopMode(mode),
  setShuffle: (on) => e.setShuffle(on),
  setQueueIndex: (visibleIndex) => e.setQueueIndex(visibleIndex),
  addToQueue: (song) => e.addToQueue(song),
  playNext: (song) => e.playNext(song),
  removeFromQueue: (visibleIndex) => e.removeFromQueue(visibleIndex),
  reorderQueue: (fromVisible, toVisible) => e.reorderQueue(fromVisible, toVisible),
  undoQueueEdit: (expected, before) => !djStore.getState().active && e.undoQueueEdit(expected, before),
  setQueue: (songs, startIndex, opts) => {
    const current = playerStore.getState();
    if (localSession() && songs.length && current.queue !== songs &&
      !(songs.length === 1 && current.queue.length === 1 && songs[0].id === current.currentSong?.id)) {
      rememberQueue(current);
    }
    e.setQueue(songs, startIndex, opts);
  },
  resumeInterrupted: snapshot => {
    if (!localSession() || !interruptedQueues().includes(snapshot)) return false;
    rememberQueue(playerStore.getState(), snapshot);
    e.resumeInterrupted(snapshot, snapshot.position, snapshot.queueContext);
    return true;
  },
  applyJourney: (expected, proposed) => e.applyJourney(expected, proposed),
  extendShuffle: (order, complete) => e.extendShuffle(order, complete),
  extendQueue: (order, complete) => e.extendQueue(order, complete),
  warm: (song) => e.warm(song),
});

/** Idempotent: boot calls this once; late callers get the same singleton. */
export const registerPlayerEngine = (): PlayerEngineImpl => {
  if (engine) return engine;

  // FR-69 / FR-70 custom blend. Installed BEFORE the engine is constructed:
  // the constructor seeds `stemMixerAvailable` from the adapter, and the
  // adapter answers that from this seam. Without a native mixer in the binary
  // (Expo Go, web, an older build) the bridge reports itself unavailable, so
  // `custom` mode keeps falling back to the plain mix instead of throwing.
  setStemMixer(getNativeStemMixer());

  registerPlayHistory();
  // Pass the same handler directly to each platform. Metro strips the
  // Android listener on iOS, so there must be no separate global setter.
  const onRemoteTrackCommand = (kind: "next" | "previous") => routeRemoteCommand({ kind });
  let adapter: AudioAdapter | null = null;
  const created = new PlayerEngineImpl({
    createPlayer: () => {
      adapter = createExpoAudioAdapter(onRemoteTrackCommand);
      return adapter;
    },
    resolveDataUrl: (mediaId) => oms().media.dataUrl(mediaId),
    recordPlay: (songId) => {
      rememberPlay(songId);
      // E a marca local que o Início usa para não promover a álbum o que
      // foi só uma faixa de uma playlist (lib/playContext).
      const st = playerStore.getState();
      const song =
        st.currentSong?.id === songId
          ? st.currentSong
          : (st.queue.find((s) => s.id === songId) ?? null);
      if (song) noteSongPlayed(song, st.queueContext);
    },
    persistence: createListenerSettingsPersistence(),
    onLockScreenUpdate: (song: Song | null) => {
      if (adapter) publishLockScreen(adapter, song);
    },
  });
  engine = created;

  setBaseTransport(engineTransport(created));

  // FR-63 lock-screen next/previous. The local `oms-native` module owns the
  // two MPRemoteCommandCenter commands expo-audio never registers; the events
  // land on routeRemoteCommand, which dispatches through contracts/transport,
  // so on a controller device they advance the ACTIVE device. Inert wherever
  // the native module is absent (Android, web, Expo Go).
  setRemoteTrackRouter(createRemoteTrackRouter(getRemoteTrackCommands(), onRemoteTrackCommand));

  // Logout / auth loss: stop the audio, drop the previous user's queue and
  // clear the lock screen. Runs even when DELETE /sessions/current fails.
  registerLogoutTask(() => {
    created.resetForLogout();
  });

  // Playback category + background + doNotMix: without doNotMix the OS may
  // not associate lock screen controls with the player (expo-audio docs);
  // without setActiveForLockScreen Android kills background audio at ~3 min.
  void setAudioModeAsync({
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    interruptionMode: "doNotMix",
  }).catch(() => undefined);

  return created;
};

/** The engine singleton; registers on first use if boot has not yet. */
export const getPlayerEngine = (): PlayerEngineImpl => registerPlayerEngine();
