import { expect, test } from "bun:test";
import { createPreloadSlot } from "../nativePreload";

test("release the speculative source even when logout races a native load", async () => {
  const events: string[] = [];
  let finish!: () => void;
  const slot = createPreloadSlot(uri => new Promise(resolve => {
    events.push(uri);
    finish = resolve;
  }), async uri => { events.push("-" + uri); });
  void slot("A");
  await Promise.resolve();
  void slot("B");
  const done = slot(null);
  finish();
  await done;
  expect(events).toEqual(["A", "-A"]);
});

test("deduplicate, release before replacing and tolerate native errors", async () => {
  const events: string[] = [];
  const slot = createPreloadSlot(async uri => {
    events.push(uri);
    if (uri === "bad") throw new Error();
  }, async uri => { events.push("-" + uri); });
  for (const uri of ["A","A","B","bad","C",null]) await slot(uri);
  expect(events).toEqual(["A","-A","B","-B","bad","C","-C"]);
});
