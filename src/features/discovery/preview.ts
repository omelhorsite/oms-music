import type { Song } from "@/domain/song";
import type { PlaybackView } from "@/remote/mirror";
import { registerPreview } from "@/player/previewInterrupt";

export interface Clip { song: Song; start: number; seconds: number }
export interface PreviewStatus { step: number; progress: number; loading: boolean }
type Snapshot = Pick<PlaybackView, "queueOrder" | "queueIndex" | "song" | "playing" | "buffering" | "passive">;
interface Ports {
  read(): Snapshot;
  canPlay(): boolean;
  subscribe(cb: () => void): () => void;
  pause(): void;
  resume(): void;
  clip(clip: Clip, signal: AbortSignal, progress: (fraction: number) => void): Promise<void>;
  update(status: PreviewStatus | null, error?: boolean): void;
}

/** Never calls setQueue, seek, or the listen recorder. The original source
 * stays loaded and paused, so resuming uses the actual native playhead. */
export function startPreview(clips: Clip[], ports: Ports): (resume?: boolean) => void {
  const original = { ...ports.read() };
  const controller = new AbortController();
  const { signal } = controller;
  let paused = !original.playing;
  const same = () => {
    const view = ports.read();
    return !view.passive && ports.canPlay() && original.queueOrder === view.queueOrder &&
      original.queueIndex === view.queueIndex && original.song?.id === view.song?.id;
  };
  if (!clips.length || !same() || original.buffering) {
    ports.update(null, true);
    return () => {};
  }

  let unsubscribe: (() => void) | undefined;
  let watchdog: ReturnType<typeof setTimeout>;
  const stop = (resume = true, error = false) => {
    if (signal.aborted) return;
    unregister();
    unsubscribe?.();
    clearTimeout(watchdog);
    controller.abort(); // synchronously silence the sample before resuming
    ports.update(null, error);
    // Even if the native pause acknowledgement is still in flight, send
    // play after pause so a quick cancel cannot leave the original silent.
    if (resume && original.playing && same()) ports.resume();
  };
  const unregister = registerPreview(() => stop(false));
  const run = async () => {
    for (const [step, clip] of clips.entries()) {
      if (signal.aborted) return;
      ports.update({ step, progress: step / clips.length, loading: true });
      clearTimeout(watchdog);
      watchdog = setTimeout(() => stop(true, true), (15 + clip.seconds) * 1000);
      await ports.clip(clip, signal, fraction => {
        if (!signal.aborted) ports.update({ step, progress: (step + fraction) / clips.length, loading: false });
      });
    }
    stop();
  };
  let started = false;
  const check = () => {
    if (signal.aborted) return;
    if (!same() || (paused && ports.read().playing)) return stop(false);
    if (!ports.read().playing && !started) {
      started = paused = true;
      void run().catch(() => stop(true, true));
    }
  };
  ports.update({ step: 0, progress: 0, loading: true });
  watchdog = setTimeout(() => stop(true, true), 2500);
  unsubscribe = ports.subscribe(check);
  if (original.playing) ports.pause();
  check();
  return stop;
}
