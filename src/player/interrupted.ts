import type { QueueContext, QueueState } from "@/domain/playback";
import { isDjClip } from "@/domain/song";
import { accountKey, onAccountChange } from "@/lib/accountScope";
import { currentSongOf } from "./queueOps";

export interface Interrupted extends QueueState {
  position: number;
  queueContext: QueueContext | null;
}

// Retain immutable queue references, not a local second copy of the active
// device's queue. No presigned URLs or song payloads go to disk.
let recent: Interrupted[] = [];
const listeners = new Set<() => void>();
function publish(next: Interrupted[]) {
  recent = next;
  for (const listener of listeners) listener();
}
onAccountChange(() => publish([]));
export const interruptedQueues = () => recent;
export function subscribeInterrupted(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function rememberQueue(state: Interrupted, replacing?: Interrupted) {
  const song = currentSongOf(state);
  if (!song || accountKey("queues") !== "queues." + encodeURIComponent(song.user_id) ||
    !Number.isFinite(state.position) || state.position < 0 ||
    state.queue.some(s => s.user_id !== song.user_id || !!s.audio_url || s.jam_song || isDjClip(s))) {
    if (replacing) publish(recent.filter(item => item !== replacing));
    return;
  }
  const { queue, queueIndex, queueOrder, shuffle, position, queueContext } = state;
  const previous = recent.filter(item => item !== replacing && item.queueOrder !== queueOrder);
  publish([{ queue, queueIndex, queueOrder, shuffle, position, queueContext }, ...previous.slice(0, 2)]);
}
