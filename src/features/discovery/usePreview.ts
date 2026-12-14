import { useCallback, useRef, useState } from "react";
import { AppState } from "react-native";
import { createAudioPlayer, type AudioStatus } from "expo-audio";
import { useFocusEffect } from "expo-router";
import { oms } from "@/api/oms";
import { useSessionStore, type SessionState } from "@/auth/session";
import { isOfflineNow } from "@/contracts/offlineFallback";
import { getTransport } from "@/contracts/transport";
import { useSheetStore } from "@/features/player/sheet/sheetStore";
import { djStore, useDjStation } from "@/features/dj/station";
import { jamStore, useJamStore } from "@/jam/store";
import { resolveSources } from "@/player/sources";
import { getPlaybackView, subscribePlaybackView, usePlaybackView } from "@/remote/mirror";
import { personalSong } from "./model";
import { startPreview, type Clip, type PreviewStatus } from "./preview";

export const account = (s: SessionState) => s.status === "authed" ? s.user?.id ?? s.session?.user_id : undefined;
export const canPlayLocally = () => !getPlaybackView().passive && !djStore.getState().active && !jamStore.getState().jam;
export function useLocalPlayback() {
  const remote = usePlaybackView(v => v.passive);
  const dj = useDjStation(s => s.active);
  const jam = useJamStore(s => !!s.jam);
  return !remote && !dj && !jam;
}

async function playClip({ song, seconds, start }: Clip, signal: AbortSignal, progress: (n: number) => void) {
  const source = resolveSources(song, "original").candidates[0];
  if (!source || source.kind === "jam" || (source.kind === "network" && isOfflineNow())) throw Error("No sample");
  const uri = source.kind === "local" ? source.uri : await oms().media.dataUrl(source.nodeId);
  if (signal.aborted) return;
  await new Promise<void>((resolve, reject) => {
    const player = createAudioPlayer({ uri }, { updateInterval: 100, keepAudioSessionActive: true });
    let phase: "load" | "seek" | "play" | "done" = "load";
    let offset = start;
    let cutoff: ReturnType<typeof setTimeout> | undefined;
    const finish = (error?: unknown) => {
      if (phase === "done") return;
      phase = "done";
      signal.removeEventListener("abort", cancel);
      clearTimeout(cutoff);
      subscription.remove();
      player.pause();
      player.remove();
      if (error) reject(error);
      else resolve();
    };
    const cancel = () => finish();
    const status = (s: AudioStatus) => {
      if (phase === "done" || signal.aborted) return;
      if (s.error) return finish(Error("Playback failed"));
      if (phase === "load" && s.isLoaded) {
        phase = "seek";
        if (s.duration > 0) offset = Math.min(start, Math.max(0, s.duration - seconds));
        void player.seekTo(offset, 0, 0).then(() => {
          if (phase !== "seek" || signal.aborted) return;
          phase = "play";
          player.volume = Math.min(1, Math.max(0, getPlaybackView().volume));
          player.play();
        }).catch(finish);
      } else if (phase === "play") {
        if (s.didJustFinish || s.currentTime >= offset + seconds) return finish();
        if (s.playing) {
          // A faulty or unsupported seek must never turn a short sample
          // into a full listen. This also covers a missed final status.
          if (!cutoff) cutoff = setTimeout(() => finish(), seconds * 1000);
          progress(Math.max(0, (s.currentTime - offset) / seconds));
        }
      }
    };
    const subscription = player.addListener("playbackStatusUpdate", status);
    signal.addEventListener("abort", cancel);
    if (player.isLoaded) status(player.currentStatus);
  });
}

export function usePreview() {
  const [status, setStatus] = useState<PreviewStatus | null>(null);
  const [error, setError] = useState(false);
  const stopRef = useRef<((resume?: boolean) => void) | null>(null);
  const stop = useCallback((resume = true) => {
    stopRef.current?.(resume);
    stopRef.current = null;
    setError(false);
  }, []);
  useFocusEffect(useCallback(() => {
    const sub = AppState.addEventListener("change", state => { if (state !== "active") stop(false); });
    const unsubscribe = useSheetStore.subscribe(s => { if (s.open) stop(); });
    return () => { sub.remove(); unsubscribe(); stop(); };
  }, [stop]));
  const toggle = (clips: Clip[]) => {
    if (status) return stop();
    const owner = account(useSessionStore.getState());
    stopRef.current = startPreview(clips, {
      read: getPlaybackView,
      canPlay: () => !!owner && account(useSessionStore.getState()) === owner && canPlayLocally() &&
        clips.every(c => personalSong(c.song, owner)),
      pause: () => getTransport().pause(),
      resume: () => getTransport().play(),
      subscribe(cb) {
        const subs = [subscribePlaybackView(cb), djStore.subscribe(cb), jamStore.subscribe(cb), useSessionStore.subscribe(cb)];
        return () => subs.forEach(remove => remove());
      },
      clip: playClip,
      update(s, failed) { setStatus(s); setError(!!failed); },
    });
  };
  return { status, error, toggle, stop };
}
