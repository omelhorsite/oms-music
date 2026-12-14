import { describe, expect, it } from "bun:test";
import { makeSong } from "@/player/__tests__/fakes";
import { interruptPreview } from "@/player/previewInterrupt";
import { startPreview } from "../preview";

function arrange(playing = true, count = 1) {
  const song = makeSong(1);
  const view = { playing, song, queueOrder: [0], queueIndex: 0, buffering: false, passive: false };
  const events: string[] = [];
  let notify = () => {};
  let end = () => {};
  const stop = startPreview(Array.from({ length: count }, () => ({ song, seconds: 12, start: 15 })), {
    read: () => view,
    canPlay: () => true,
    pause: () => events.push("pause"),
    resume: () => events.push("resume"),
    subscribe(cb) { notify = cb; return () => { notify = () => {}; }; },
    update(_status, error) { if (error) events.push("error"); },
    clip: (_clip, signal) => new Promise(resolve => {
      events.push("sample");
      end = () => { events.push("end"); resolve(); };
      signal.addEventListener("abort", () => { events.push("silence"); resolve(); });
    }),
  });
  return { view, events, stop, paused() { view.playing = false; notify(); }, end: () => end(), notify: () => notify() };
}

describe("preview ownership", () => {
  it("waits for native pause, silences the sample, then resumes", async () => {
    const p = arrange();
    expect(p.events).toEqual(["pause"]);
    p.paused();
    expect(p.events).toEqual(["pause", "sample"]);
    p.end();
    await Promise.resolve();
    expect(p.events).toEqual(["pause", "sample", "end", "silence", "resume"]);
    p.stop();
    expect(p.events.filter(e => e === "resume")).toHaveLength(1);
  });
  it("queues a resume for a quick cancel while the pause acknowledgement is in flight", () => {
    const p = arrange();
    p.stop();
    p.paused();
    expect(p.events).toEqual(["pause", "resume"]);
  });
  it("never starts a paused track or resumes after a device takeover", () => {
    const paused = arrange(false);
    paused.stop();
    expect(paused.events).toEqual(["sample", "silence"]);
    const p = arrange();
    p.paused();
    p.view.passive = true;
    p.notify();
    expect(p.events).toEqual(["pause", "sample", "silence"]);
  });
  it("drops delayed clips after queue replacement or a physical play command", async () => {
    const p = arrange();
    p.view.queueOrder = [0];
    p.paused();
    expect(p.events).toEqual(["pause"]);
    const second = arrange(true, 3);
    second.paused();
    interruptPreview();
    await Promise.resolve();
    expect(second.events).toEqual(["pause", "sample", "silence"]);
  });
  it("auditions three clips in turn while holding the same original playhead", async () => {
    const p = arrange(true, 3);
    p.paused();
    for (let i = 0; i < 3; i++) {
      expect(p.events.filter(e => e === "sample")).toHaveLength(i + 1);
      expect(p.events).not.toContain("resume");
      p.end();
      await Promise.resolve();
    }
    expect(p.events.at(-1)).toBe("resume");
  });
});
