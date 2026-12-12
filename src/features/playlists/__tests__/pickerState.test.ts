import { expect, test } from "bun:test";
import { pickerState } from "../pickerState";

const ready = { isPending: false, isError: false, isPaused: false, isPlaceholderData: false };
const waiting = { ...ready, isPending: true };
const failed = { ...ready, isError: true };
const preview = { ...ready, isPlaceholderData: true };

test("a cached playlist is visible but cannot toggle until membership is known", () => {
  expect(pickerState(preview, waiting, true)).toBe("loading");
  expect(pickerState(preview, ready, true)).toBe("ready");
});

test("show retry after either failure, including when cached rows are visible", () => {
  expect(pickerState(failed, ready, false)).toBe("error");
  expect(pickerState(ready, failed, true)).toBe("error");
  expect(pickerState(ready, { ...waiting, isPaused: true }, true)).toBe("error");
  expect(pickerState(ready, waiting, true)).toBe("loading");
  expect(pickerState(ready, ready, true)).toBe("ready");
});

test("only a complete list can prove there are no editable playlists", () => {
  expect(pickerState(waiting, ready, false)).toBe("loading");
  expect(pickerState(preview, ready, false)).toBe("loading");
  expect(pickerState(ready, waiting, false)).toBe("empty");
  expect(pickerState(ready, failed, false)).toBe("empty");
});
