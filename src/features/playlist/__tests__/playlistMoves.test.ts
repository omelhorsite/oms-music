import { expect, test } from "bun:test";
import type { PlaylistMove } from "@/api/queries/playlistOrder";
import { ApiError } from "@/domain/api";
import type { PlaylistSong } from "@/domain/playlist";
import { playlistMoves, reorderPages, type MoveNotice } from "../playlistMoves";

function setup({ full = false, legacy = false, reject = 0, changed = false } = {}) {
  const state = {
    ids: [1, 2, 3], live: true, refresh: 0, notice: null as MoveNotice | null,
    calls: [] as PlaylistMove[], old: [] as number[][],
  };
  const writer = playlistMoves({
    read: () => ({ ids: state.ids, full }),
    write: ids => { state.ids = ids; },
    current: () => state.live,
    order: async () => legacy ? null : {
      revision: "r0", song_ids: changed ? [2, 1, 3, 4] : full ? [1, 2, 3] : [1, 2, 3, 4],
    },
    move: async body => {
      state.calls.push(body);
      if (state.calls.length === reject) throw new ApiError(409, "conflict");
      return { revision: "r" + state.calls.length };
    },
    legacy: async ids => { state.old.push(ids); },
    refresh: () => { state.refresh++; },
    notify: notice => { state.notice = notice; },
  });
  return { writer, state };
}

test("moving to the end of a page anchors before the hidden song, and undo uses the returned revision", async () => {
  const { state, writer } = setup();
  const done = writer.move(0, 2, state.ids);
  expect(state.ids).toEqual([2, 3, 1]);
  await done;
  expect(writer.canUndo()).toBe(true);
  await writer.undo();
  expect(state.calls).toEqual([
    { revision: "r0", song_id: 1, before_song_id: 4 },
    { revision: "r1", song_id: 1, before_song_id: 2 },
  ]);
  expect(state.ids).toEqual([1, 2, 3]);
  expect(state.refresh).toBe(0);
  expect(writer.canUndo()).toBe(false);
});

test("the actual end has a null anchor, and rapid moves share a revision chain", async () => {
  const { state, writer } = setup({ full: true });
  const done = writer.move(0, 2, state.ids);
  writer.move(0, 1, state.ids);
  expect(state.ids).toEqual([3, 2, 1]);
  await done;
  expect(state.calls).toEqual([
    { revision: "r0", song_id: 1, before_song_id: null },
    { revision: "r1", song_id: 2, before_song_id: 1 },
  ]);
  await writer.undo();
  expect(state.ids).toEqual([2, 3, 1]);
});

for (const reject of [1, 2]) {
  test(`conflict at operation ${reject} rolls back only unconfirmed edits`, async () => {
    const { state, writer } = setup({ reject });
    const done = writer.move(0, 2, state.ids);
    writer.move(0, 1, state.ids);
    await done;
    expect(state.ids).toEqual(reject === 1 ? [1, 2, 3] : [2, 3, 1]);
    expect(state.calls).toHaveLength(reject);
    expect(state.notice).toBe("changed");
    expect(state.refresh).toBe(1);
    expect(writer.canUndo()).toBe(false);
  });
}

test("order changed on another device or account switched during fetch never writes", async () => {
  for (const changed of [true, false]) {
    const { state, writer } = setup({ changed });
    const done = writer.move(0, 2, state.ids);
    state.live = changed;
    await done;
    expect(state.calls).toHaveLength(0);
    expect(state.refresh).toBe(changed ? 1 : 0);
  }
});

test("old servers never receive a partial permutation", async () => {
  for (const full of [true, false]) {
    const { state, writer } = setup({ legacy: true, full });
    await writer.move(0, 2, state.ids);
    expect(state.old).toEqual(full ? [[2, 3, 1]] : []);
    expect(state.ids).toEqual(full ? [2, 3, 1] : [1, 2, 3]);
    expect(state.notice).toBe(full ? "moved" : "unavailable");
  }
});

test("cache projection keeps join rows, position slots and a concurrently loaded page", () => {
  const rows = [1, 2, 3, 4, 5].map(id => ({ id: id + 10, song_id: id, position: id - 1 }) as PlaylistSong);
  const pages = [rows.slice(0, 2), rows.slice(2, 4), rows.slice(4)];
  const next = reorderPages(pages, [2, 3, 4, 1]);
  expect(next.map(page => page.map(row => row.id))).toEqual([[12, 13], [14, 11], [15]]);
  expect(next.flat().map(row => row.position)).toEqual([0, 1, 2, 3, 4]);
  expect(reorderPages(next, [1, 2, 3, 4])).toEqual(pages);
});
