/**
 * O leitor visto pelo editor de letras: tocar ESTA música, saltar, e a
 * posição de agora com precisão de centésimas (extrapolada entre as leituras
 * do leitor, como a letra do ecrã do leitor).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { getTransport } from "@/contracts/transport";
import type { Song } from "@/domain/song";
import { estimatePosition } from "@/lyrics/lrc";
import { getPlaybackView, subscribePlaybackView } from "@/remote/mirror";

export interface SongPlayback {
  /** Esta música é a que está carregada no leitor. */
  current: boolean;
  playing: boolean;
  duration: number;
  /** Lê a posição de agora (segundos). */
  now: () => number;
  toggle: () => void;
  playFrom: (seconds: number) => void;
  seek: (seconds: number) => void;
}

const isThis = (song: Song): boolean => getPlaybackView().song?.id === song.id;

export const useSongPlayback = (song: Song): SongPlayback => {
  const [state, setState] = useState({ current: false, playing: false, duration: song.duration });
  const clock = useRef({ position: 0, at: 0, playing: false, rate: 1, duration: 0 });

  useEffect(() => {
    const read = () => {
      const v = getPlaybackView();
      const mine = v.song?.id === song.id;
      clock.current = {
        position: mine ? v.position : 0,
        at: Date.now(),
        playing: mine && v.playing,
        rate: v.rate || 1,
        duration: mine ? v.duration : song.duration,
      };
      const next = { current: mine && v.duration > 0, playing: mine && v.playing, duration: (mine && v.duration) || song.duration };
      setState((prev) =>
        prev.current === next.current && prev.playing === next.playing && Math.abs(prev.duration - next.duration) < 0.5 ? prev : next,
      );
    };
    read();
    return subscribePlaybackView(read);
  }, [song.id, song.duration]);

  const now = useCallback(() => estimatePosition(clock.current, Date.now()), []);

  const start = useCallback(
    (seconds: number) => {
      const transport = getTransport();
      if (!isThis(song)) {
        transport.setQueue([song], 0, { context: null });
        // O leitor só aceita o salto depois de carregar a fonte.
        const started = Date.now();
        const wait = () => {
          if (isThis(song) && getPlaybackView().duration > 0) {
            if (seconds > 0.2) transport.seek(seconds);
            transport.play();
          } else if (Date.now() - started < 8000) setTimeout(wait, 120);
        };
        wait();
        return;
      }
      transport.seek(seconds);
      transport.play();
    },
    [song],
  );

  const toggle = useCallback(() => {
    if (!isThis(song)) start(0);
    else getTransport().toggle();
  }, [song, start]);

  const seek = useCallback(
    (seconds: number) => {
      if (isThis(song)) getTransport().seek(Math.max(0, seconds));
    },
    [song],
  );

  return { ...state, now, toggle, playFrom: start, seek };
};

/** A posição a correr: 20 vezes por segundo a tocar, 4 parada. */
export const useFrame = (read: () => number, playing: boolean): number => {
  const [value, setValue] = useState(read);
  useEffect(() => {
    const id = setInterval(() => setValue(read()), playing ? 50 : 250);
    return () => clearInterval(id);
  }, [read, playing]);
  return value;
};
