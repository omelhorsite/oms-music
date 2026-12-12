import { test, expect } from "bun:test";
import { toSongId } from "@/domain/ids";
import { type PendingPlay, createPlayOutbox } from "../playOutbox";

const play = (i: number): PendingPlay => ({
  event_id: String(i), song_id: toSongId("42"), played_at: "2026-12-10T12:30:00Z", source: "web",
});
test("offline events survive restart and retry without crossing accounts", async () => {
  const data = new Map<string, PendingPlay[]>();
  const store = {
    read: (id: string) => data.get(id) ?? [],
    write: (id: string, rows: PendingPlay[]) => { data.set(id, rows); },
  };
  let owner: string | null = null;
  const first = createPlayOutbox(store, () => owner, async () => { throw Error("offline"); });
  for (let i = 0; i < 53; ++i) first.add("a", play(i));
  owner = "a";
  await expect(first.flush()).rejects.toThrow("offline");
  const calls: number[] = [];
  const second = createPlayOutbox(store, () => owner, async (id, events) => {
    expect(id).toBe("a");
    calls.push(events.length);
    if (calls.length === 1) {
      expect(events[0]).toEqual(play(0));
      first.add("a", play(53));
      owner = "b";
    }
    return { events: events.map((e) => ({ event_id: e.event_id, status: "deduped" as const })) };
  });
  await second.flush();
  expect(store.read("a").length).toBe(4);
  await second.flush();
  owner = "a";
  await Promise.all([second.flush(), second.flush()]);
  expect(calls).toEqual([50, 4]);
  expect(store.read("a")).toEqual([]);
});

test("a failed storage write does not send the same batch in a loop", async () => {
  let calls = 0;
  const outbox = createPlayOutbox({ read: () => [play(1)], write: () => {} }, () => "a", async () => {
    if (++calls > 1) throw Error("sent twice");
    return { events: [{ event_id: "1", status: "created" }] };
  });
  await expect(outbox.flush()).rejects.toThrow("not persisted");
  expect(calls).toBe(1);
});
