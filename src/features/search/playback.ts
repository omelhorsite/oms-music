/**
 * Liga as acções de `playActions` ao transporte, à Jam e ao haptics (ver o
 * comentário de lá para as regras).
 */
import { showQueueAddition } from "@/features/home/queueFeedback";
import { useMemo } from "react";
import { getTransport } from "@/contracts/transport";
import type { Song } from "@/domain/song";
import { haptics } from "@/lib/haptics";
import { jamPropose } from "@/jam/channel";
import { isCasting } from "@/cast/store";
import { djStore } from "@/features/dj/station";
import { getPlaybackView } from "@/remote/mirror";
import { jamStore, selectCanPropose, useJamStore } from "@/jam/store";
import {
  playSearchResults,
  playSearchSong,
  queueSearchSong,
  type SearchPlayDeps,
} from "./playActions";

function localQueue(): SearchPlayDeps["localQueue"] {
  const view = getPlaybackView();
  if (view.passive || !view.song || jamStore.getState().jam || djStore.getState().active || isCasting()) return;
  const next = view.queue[view.queueOrder[view.queueIndex + 1]];
  if (!next) return;
  return {
    current: view.song.id, next: next.id, index: view.queueIndex,
    jump: (index) => getTransport().setQueueIndex(index),
  };
}

export interface SearchPlayback {
  /** A Jam deixa propor: "Tocar resultados" não existe nesse estado. */
  canPlayResults: boolean;
  playSong(song: Song): void;
  playResults(songs: Song[]): void;
  playNext(song: Song): void;
}

/** O transporte é resolvido no momento da chamada (decorador remoto/Cast). */
export const useSearchPlayback = (): SearchPlayback => {
  const canPropose = useJamStore(selectCanPropose);
  return useMemo(() => {
    const deps = (): SearchPlayDeps => ({
      canPropose: selectCanPropose(jamStore.getState()),
      localQueue: localQueue(),
      setQueue: (songs, startIndex, opts) => getTransport().setQueue(songs, startIndex, opts),
      playNext: (song) => getTransport().playNext(song),
      propose: (songId) => void jamPropose(songId),
    });
    return {
      canPlayResults: !canPropose,
      playSong: (song) => {
        haptics.tap();
        playSearchSong(song, deps());
      },
      playResults: (songs) => {
        if (songs.length === 0 || canPropose) return;
        haptics.tap();
        playSearchResults(songs, deps());
      },
      playNext: (song) => {
        haptics.tap();
        const length = getPlaybackView().queueOrder.length;
        if (queueSearchSong(song, deps()) === "queued") showQueueAddition(song, length);
      },
    };
  }, [canPropose]);
};
