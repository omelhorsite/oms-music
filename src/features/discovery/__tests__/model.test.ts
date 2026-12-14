import { describe, expect, it } from "bun:test";
import type { SongArtistEntry } from "@/domain/song";
import { makeSong } from "@/player/__tests__/fakes";
import * as ops from "@/player/queueOps";
import { dailyPicks, planJourney, previewStart } from "../model";

const now = Date.parse("2026-07-12T12:00:00Z");
const artist = { artist_id: 7, role: "primary" } as SongArtistEntry;
const album = { album: "A", artists: [artist] };

describe("Redescobrir", () => {
  it("uses verifiable reasons, excludes other accounts and matches primary artists", () => {
    const song = makeSong(2, { ...album, isrc: "X" });
    const recent = [{ song, last_played_at: "2026-06-12T12:00:00Z" }];
    const latest = [makeSong(4, { created_at: "2026-07-01T12:00:00Z" })];
    const siblings = [
      makeSong(5, { ...album, isrc: "X" }),
      makeSong(6, { ...album, user_id: "other" }),
      makeSong(7, { ...album, artists: [{ ...artist, artist_id: 9 }] }),
      makeSong(8, { ...album, jam_song: true }),
      makeSong(9, album),
    ];
    const choose = () => dailyPicks("user-1", "12", now, recent, latest, song, siblings);
    expect(choose()).toEqual(choose());
    expect(choose().map(p => p.song.id)).toEqual([2, 9, 4]);
    expect(choose().map(p => p.reason)).toEqual([
      { kind: "away", days: 30 }, { kind: "album", anchor: song.title }, { kind: "added" },
    ]);
  });
  it("falls back honestly on a tiny library or a more recent repeat", () => {
    const song = makeSong(1);
    const picks = dailyPicks("user-1", "day", now, [
      { song, last_played_at: "2025-01-02" }, { song, last_played_at: "2026-07-11" },
    ], [song, makeSong(3, { user_id: "another" }), makeSong(5, { dj_clip: {} as never })]);
    expect(picks).toEqual([{ song, reason: { kind: "library" } }]);
    expect(dailyPicks("user-1", "day", now, [], [])).toEqual([]);
  });
  it("uses a full available chorus, in seconds, and handles short files", () => {
    const section = { type: "chorus" as const, intensity: 0.6, group: 2, t: 12_000, big: true };
    expect(previewStart(90, 12, [section, { ...section, intensity: 1, t: 82_000 }])).toBe(12);
    expect(previewStart(60, 12)).toBe(20);
    expect(previewStart(14, 12)).toBe(2);
    expect(previewStart(7, 12)).toBe(0);
    expect(previewStart(NaN, 12)).toBe(0);
  });
});

describe("Viagem", () => {
  const songs = [115, 150, 100, 120].map((bpm, i) => makeSong(i + 1, { bpm }));
  const q = ops.setQueue(songs, false);
  it("builds up, winds down, or stays close to the current tempo", () => {
    expect(planJourney(songs, q.queueOrder, 0, "rise", false).next).toEqual([0,2,3,1]);
    expect(planJourney(songs, q.queueOrder, 0, "ease", false).next).toEqual([0,1,3,2]);
    expect(planJourney(songs, q.queueOrder, 0, "steady", false).next).toEqual([0,3,2,1]);
    expect(planJourney(songs, q.queueOrder, 0, "rise", true).changed).toBe(false);
  });
  it("holds album runs, missing tempos and old orders with unknown provenance", () => {
    const queue = [makeSong(11, album), makeSong(12, { ...album, bpm: 200 }), songs[1]!, makeSong(13), songs[2]!];
    const { queueOrder } = ops.setQueue(queue, false);
    expect(planJourney(queue, queueOrder, 0, "rise", false).next).toEqual([0,1,4,3,2]);
    expect(planJourney(queue, [...queueOrder], 0, "rise", false).changed).toBe(false);
    expect(ops.journeyQueue({ ...q, queueOrder: [...q.queueOrder] }, q.queueOrder, [0,2,1,3]).queueOrder).toEqual(q.queueOrder);
  });
  it("keeps the manually selected occurrence while moving an identical song", () => {
    const next = ops.playNext(q, songs[1]!);
    const plan = planJourney(next.queue, next.queueOrder, 0, "rise", false);
    expect(plan.next).toEqual([0,4,2,3,1]);
    expect(ops.journeyQueue(next, next.queueOrder, [0,1,2,3,4])).toBe(next);
    const applied = ops.journeyQueue(next, next.queueOrder, plan.next);
    expect(applied.queueOrder).toEqual(plan.next);
    expect(ops.currentSongOf(applied)).toBe(ops.currentSongOf(next));
    expect(ops.journeyQueue(applied, applied.queueOrder, next.queueOrder).queueOrder).toEqual(next.queueOrder);
    expect(ops.journeyQueue(applied, next.queueOrder, next.queueOrder)).toBe(applied);
  });
  it("remaps manual indices after deletion, movement and shuffle", () => {
    const moved = ops.reorderQueue(ops.addToQueue(q, songs[1]!), 3, 1);
    expect(ops.manualQueueEntries(moved.queueOrder)).toEqual(new Set([4,3]));
    const removed = ops.removeFromQueue(moved, 2);
    expect(ops.manualQueueEntries(removed.queueOrder)).toEqual(new Set([3,2]));
    const shuffled = ops.setShuffle(removed, true, () => 0.2);
    expect(ops.manualQueueEntries(shuffled.queueOrder)).toEqual(new Set([3,2]));
    const after = ops.removeFromQueue(shuffled, shuffled.queueOrder.indexOf(2));
    expect(ops.manualQueueEntries(after.queueOrder)).toEqual(new Set([2]));
    expect(ops.manualQueueEntries(q.queueOrder)).toEqual(new Set());
  });
  it("rejects malformed or outdated plans and protects history and current", () => {
    const current = ops.setQueueIndex(q, 1);
    for (const order of [[0,1,3,3], [0,1,2], [1,0,2,3], [0,2,1,3]]) {
      expect(ops.journeyQueue(current, current.queueOrder, order)).toBe(current);
    }
    const restored = ops.sanitizeSnapshot(q.queue, q.queueOrder, 0);
    expect(ops.journeyQueue(restored, restored.queueOrder, [0,2,3,1])).toBe(restored);
  });
});
