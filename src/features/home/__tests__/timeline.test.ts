import { test, expect } from "bun:test";
import { bounds, visibleListens, playlistSeed, type Listen } from "../timeline";

test("last evening is 18:00 to local midnight, including a change of month", () => {
  const range = bounds("evening", new Date(2026, 2, 1, 4));
  expect(range.from).toBe(new Date(2026, 1, 28, 18).toISOString());
  expect(range.until).toBe(new Date(2026, 2, 1).toISOString());
  expect(bounds("all", new Date())).toEqual({});
});

test("history preserves repeats but playlist seeds are unique in chronological order", () => {
  const rows = [3,1,2,1].map(id => ({ song: { id, title: id === 1 ? "São" : "Luz" } } as Listen));
  expect(visibleListens(rows, "sao")).toEqual([rows[1],rows[3]]);
  expect(playlistSeed(rows)).toEqual([1,2,3]);
});
