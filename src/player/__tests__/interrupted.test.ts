import { expect, test } from "bun:test";
import type { Song } from "@/domain/song";
import { setAccountScope } from "@/lib/accountScope";
import { rememberQueue, interruptedQueues } from "../interrupted";
import { currentSongOf, manualQueueEntries, markManualQueueEntries } from "../queueOps";

test("session history keeps shuffled duplicate occurrences and manual slots private", () => {
  setAccountScope("a");
  try {
    const queue = [1,2,1].map(id => ({ id, user_id: "a" } as Song));
    const make = (position: number) => ({
      queue, queueOrder: markManualQueueEntries([2,0,1],[1]), queueIndex: 1,
      shuffle: true, position, queueContext: null,
    });
    for (const i of [1,2,3,4]) rememberQueue(make(i));
    const latest = interruptedQueues()[0];
    expect(currentSongOf(latest)).toBe(queue[0]);
    expect(manualQueueEntries(latest.queueOrder)?.has(1)).toBe(true);
    rememberQueue({ ...make(6), queue: queue.map(s => ({ ...s, audio_url: "private" })) });
    expect(interruptedQueues().map(s => s.position)).toEqual([4,3,2]);
    rememberQueue(make(5),latest);
    expect(interruptedQueues().map(s => s.position)).toEqual([5,3,2]);
    setAccountScope("b");
    rememberQueue(make(7));
    expect(interruptedQueues()).toEqual([]);
  } finally { setAccountScope(null); }
});
