import { useSessionStore } from "@/auth/session";
import { isCasting, useCastStore } from "@/cast/store";
import { getTransport } from "@/contracts/transport";
import type { Song } from "@/domain/song";
import { djStore, useDjStation } from "@/features/dj/station";
import { jamStore, useJamStore } from "@/jam/store";
import { getPlayerEngine } from "@/player/register";
import { getPlaybackView, usePlaybackView } from "@/remote/mirror";
import { identity, inBounds, isLibrarySong, type Interval } from "./model";

const account = (s: ReturnType<typeof useSessionStore.getState>) =>
  s.status === "authed" ? s.user?.id ?? s.session?.user_id ?? null : null;
export const useMomentOwner = () => useSessionStore(account);

export function useCanMark() {
  const song = usePlaybackView((v) => v.song);
  const local = usePlaybackView((v) => !v.passive);
  const casting = useCastStore(isCasting);
  const jam = useJamStore((s) => !!s.jam);
  const dj = useDjStation((s) => s.active);
  const owner = useMomentOwner();
  return local && !casting && !jam && !dj && isLibrarySong(song, owner);
}

export function playInterval(song: Song, range: Interval, loop: boolean): boolean {
  const view = getPlaybackView();
  if (view.passive || isCasting() || jamStore.getState().jam || djStore.getState().active ||
      !isLibrarySong(song, account(useSessionStore.getState()))) return false;
  const same = view.song?.id === song.id;
  if (same && !isLibrarySong(view.song, song.user_id)) return false;
  const replaced = same && view.song && identity(view.song) !== identity(song);
  if (!inBounds(range, (same && !replaced && view.duration) || song.duration)) return false;
  const transport = getTransport();
  const engine = getPlayerEngine();
  if (replaced) {
    // Re-selecting the same id normally keeps its running source. The user
    // confirmed a different edition, so resolve it again before seeking.
    engine.stopAndClearSource();
    engine.patchQueueSong(song.id, song);
  }
  if (!same) {
    if (!view.song) transport.setQueue([song], 0, { shuffle: false });
    else {
      transport.playNext(song);
      transport.setQueueIndex(view.queueIndex + 1);
    }
  }
  if (getPlaybackView().song?.id !== song.id) return false;
  if (loop && range.end !== null) {
    if (!engine.setAbLoopRange(range.start, range.end)) return false;
  } else engine.clearAbLoop();
  transport.seek(range.start);
  if (same) transport.play();
  return true;
}
