import { expect, test } from "bun:test";
import { rowEditOffset } from "../rowDragMath";

test("the new slot of each moved neighbour starts exactly where it used to be", () => {
  const offsets = (from: number, to: number) => [0, 1, 2, 3].map(i => rowEditOffset(i, from, to));
  expect(offsets(3, 0)).toEqual([3, -1, -1, -1]);
  expect(offsets(1, 3)).toEqual([0, 1, 1, -2]);
  expect(offsets(2, -1)).toEqual([0, 0, 1, 1]);
  expect(offsets(-1, 1)).toEqual([0, 0, -1, -1]);
});
