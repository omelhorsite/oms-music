import { expect, test } from "bun:test";
import type { Song } from "@/domain/song";
import { fastShuffle } from "../fastShuffle";
import { extendShuffle, isPermutation, setQueue } from "@/player/queueOps";

const songs = (ids: number[]) => ids.map(id => ({ id } as Song));
const order = { revision: "a", song_ids: Array.from({ length: 5000 }, (_, i) => i + 1) };
const visible = songs(order.song_ids.slice(0, 100));

// Swap the last song with the first, then leave all remaining slots alone.
function lastFirst() {
  let first = true;
  return () => {
    if (!first) return 0.999999;
    first = false;
    return 0;
  };
}

test("a 5000-song playlist can start on the last page, without loading every title first", async () => {
  const reads: number[][] = [];
  const groups = fastShuffle(order, visible, async ids => {
    reads.push(ids);
    return songs(ids).reverse();
  }, () => true, lastFirst())!;
  const head = (await groups.next())!;
  expect(head).toHaveLength(12);
  expect(reads).toEqual([[5000]]);
  expect(head[11].id).toBe(5000);
  let queue = setQueue(head, true, 11);
  while (groups.more()) {
    const next = (await groups.next())!;
    queue = extendShuffle(queue, next)!;
    expect(queue.queue[queue.queueOrder[0]].id).toBe(5000);
  }
  expect(queue.queue.map(s => s.id)).toEqual(order.song_ids);
  expect(isPermutation(queue.queueOrder, 5000)).toBe(true);
  expect(reads.every(ids => ids.length <= 100)).toBe(true);
  expect(reads.flat()).toHaveLength(4900);
});

test("old servers or stale visible prefixes keep the existing paged playback path", () => {
  const load = async () => { throw new Error("unexpected lookup"); };
  expect(fastShuffle(null, visible, load, () => true)).toBeNull();
  expect(fastShuffle(order, visible.slice(1), load, () => true)).toBeNull();
});

test("a missing or incorrect song does not advance the batch, and a stale response is ignored", async () => {
  let live = true;
  let attempt = 0;
  const groups = fastShuffle(order, visible, async ids => {
    if (++attempt === 1) return songs([4000]);
    if (attempt === 3) live = false;
    return songs(ids);
  }, () => live, lastFirst())!;
  await expect(groups.next()).rejects.toThrow("Missing playlist songs");
  expect(await groups.next()).toHaveLength(12);
  expect(await groups.next()).toBeNull();
  expect(attempt).toBe(3);
});
