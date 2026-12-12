/**
 * Audit 05: ouvir a partir da pesquisa e UMA acção para a linha, o melhor
 * resultado e a sugestão; "Tocar resultados" é explícito, "Tocar a seguir"
 * não perde a fila, e numa Jam a fila local nunca se toca.
 */
import { describe, expect, it } from "bun:test";
import type { SongId } from "@/domain/ids";
import type { Song } from "@/domain/song";
import {
  playSearchResults,
  playSearchSong,
  queueSearchSong,
  type SearchPlayDeps,
} from "../playActions";

const song = (id: number, title: string): Song =>
  ({ id: id as unknown as SongId, title }) as unknown as Song;

const harness = (canPropose = false) => {
  const calls: string[] = [];
  const deps: SearchPlayDeps = {
    canPropose,
    setQueue: (songs, index, opts) =>
      calls.push(`setQueue:${songs.map((s) => s.id).join(",")}@${index}:shuffle=${opts.shuffle}`),
    playNext: (s) => calls.push(`playNext:${s.id}`),
    propose: (id) => calls.push(`propose:${id}`),
  };
  return { calls, deps };
};

describe("playSearchSong", () => {
  it("plays exactly that song, never the rest of the results", () => {
    const { calls, deps } = harness();
    expect(playSearchSong(song(7, "Cinderela"), deps)).toBe("played");
    expect(calls).toEqual(["setQueue:7@0:shuffle=false"]);
  });

  it("inserts just this result before the next track, preserving the rest of the queue", () => {
    const { calls, deps } = harness();
    deps.localQueue = {
      current: song(2, "a").id, next: song(3, "b").id, index: 4,
      jump: (index) => calls.push("jump:" + index),
    };
    playSearchSong(song(7, "c"), deps);
    expect(calls).toEqual(["playNext:7", "jump:5"]);
    calls.length = 0;
    playSearchSong(song(3, "b"), deps);
    expect(calls).toEqual(["jump:5"]);
    calls.length = 0;
    playSearchSong(song(2, "a"), deps);
    expect(calls).toEqual(["jump:4"]);
  });

  it("proposes to a jam that accepts proposals and leaves the local queue alone", () => {
    const { calls, deps } = harness(true);
    expect(playSearchSong(song(7, "Cinderela"), deps)).toBe("proposed");
    expect(calls).toEqual(["propose:7"]);
  });
});

describe("playSearchResults", () => {
  it("queues the whole list from the first song, in order", () => {
    const { calls, deps } = harness();
    expect(playSearchResults([song(1, "a"), song(2, "b"), song(3, "c")], deps)).toBe("played");
    expect(calls).toEqual(["setQueue:1,2,3@0:shuffle=false"]);
  });

  it("does nothing for an empty list", () => {
    const { calls, deps } = harness();
    expect(playSearchResults([], deps)).toBe("blocked");
    expect(calls).toEqual([]);
  });

  it("is blocked in a jam that accepts proposals (no twenty proposals at once)", () => {
    const { calls, deps } = harness(true);
    expect(playSearchResults([song(1, "a"), song(2, "b")], deps)).toBe("blocked");
    expect(calls).toEqual([]);
  });
});

describe("queueSearchSong", () => {
  it("adds after the current song without touching the rest of the queue", () => {
    const { calls, deps } = harness();
    expect(queueSearchSong(song(9, "x"), deps)).toBe("queued");
    expect(calls).toEqual(["playNext:9"]);
  });

  it("proposes instead in a jam that accepts proposals", () => {
    const { calls, deps } = harness(true);
    expect(queueSearchSong(song(9, "x"), deps)).toBe("proposed");
    expect(calls).toEqual(["propose:9"]);
  });
});
