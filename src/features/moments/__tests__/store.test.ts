import { afterEach, expect, it, mock } from "bun:test";
import { setAccountScope } from "@/lib/accountScope";
import { makeSong } from "@/player/__tests__/fakes";
import { makeMoment } from "../model";

const storage = new Map<string, string>();
mock.module("@/db/kv", () => ({
  kvGet: (key: string) => storage.get(key) ?? null,
  kvSet: (key: string, value: string) => { storage.set(key, value); },
  kvGetJson: (key: string) => JSON.parse(storage.get(key) ?? "null"),
  kvSetJson: (key: string, value: unknown) => { storage.set(key, JSON.stringify(value)); },
  kvRemove: (key: string) => { storage.delete(key); },
}));
const { updateMoment, getMoments } = await import("../store");
afterEach(() => {
  setAccountScope(null);
  storage.clear();
});

it("isola momentos e gravações por conta, sem duplicar o mesmo marcador", () => {
  const moment = makeMoment(makeSong(7), 120, { start: 5, end: null });
  expect(updateMoment("user-1", moment)).toBe(false);
  setAccountScope("user-1");
  expect(updateMoment("user-1", moment)).toBe(true);
  expect(updateMoment("user-1", moment)).toBe(true);
  expect(getMoments()).toEqual([moment]);
  setAccountScope("user-2");
  expect(getMoments()).toEqual([]);
  expect(updateMoment("user-1", moment, true)).toBe(false);
  setAccountScope("user-1");
  expect(getMoments()).toEqual([moment]);
  expect(updateMoment("user-1", moment, true)).toBe(true);
  expect(getMoments()).toEqual([]);
});
