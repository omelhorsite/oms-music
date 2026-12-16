import { describe, expect, it } from "bun:test";
import type { QueueState } from "@/domain/playback";
import { makeSong } from "@/player/__tests__/fakes";
import * as ops from "@/player/queueOps";
import { afterUndo, appendEdit, canEditQueue, editMatches, projectedEdit, type QueueEdit } from "../queueEdits";

const A = makeSong(1);
const B = makeSong(2);
const C = makeSong(3);
const initial = (): QueueState => ({
  queue: [A, B, C, A, B],
  queueOrder: ops.markManualQueueEntries([4, 3, 0, 1, 2], [1]),
  queueIndex: 1,
  shuffle: true,
});

function edit(before: QueueState, from: number, to: number | null): QueueEdit {
  return { before, after: projectedEdit(before, from, to), from, to, jamId: null, device: null, message: "" };
}

describe("edições da fila", () => {
  it("move a ocorrência certa sem duplicar nem mudar a faixa em reprodução", () => {
    const s = initial();
    const next = edit(s, 4, 2);
    expect(next.after.queueOrder).toEqual([4, 3, 2, 0, 1]);
    expect(next.after.queue).toBe(s.queue);
    expect(next.after.queueIndex).toBe(1);
    const last = edit(next.after, 3, 4);
    expect(last.after.queueOrder).toEqual([4, 3, 2, 1, 0]);
    expect(ops.currentSongOf(last.after)).toBe(A);
  });

  it("desfaz várias edições sem ressuscitar ordens antigas ou fixar novas faixas na Jornada", () => {
    const before = initial();
    const move = edit(before, 4, 2);
    const remove = edit(move.after, 0, null);
    let history = appendEdit([move], remove);
    const restored = ops.undoQueueEdit(remove.after, remove.after, remove.before);
    expect(restored).toEqual(move.after);
    expect(restored.queueOrder).not.toBe(move.after.queueOrder);
    history = afterUndo(history, restored);
    expect(editMatches(history[0]!, restored, null, null)).toBe(true);
    const original = ops.undoQueueEdit(restored, history[0]!.after, history[0]!.before);
    expect(original).toEqual(before);
    expect(original.queueOrder).not.toBe(before.queueOrder);
    expect(ops.manualQueueEntries(original.queueOrder)).toEqual(new Set([1]));
    expect(afterUndo(history, original)).toEqual([]);
  });

  it("recusa outra fila do mesmo tamanho, avanço para outra ocorrência e troca de Jam", () => {
    const e = edit(initial(), 4, 3);
    const another = { ...e.after, queueOrder: [...e.after.queueOrder] };
    const advanced = { ...e.after, queueIndex: 2 };
    for (const current of [another, advanced]) {
      expect(editMatches(e, current, null, null)).toBe(false);
      expect(ops.undoQueueEdit(current, e.after, e.before)).toBe(current);
    }
    expect(editMatches(e, e.after, null, 2)).toBe(false);
    expect(appendEdit([e], edit(another, 4, 2))).toHaveLength(1);
  });

  it("só oferece o desfazer remoto após confirmação na fila do mesmo aparelho", () => {
    const e = { ...edit(initial(), 2, null), device: "a" };
    const remote = JSON.parse(JSON.stringify(e.after)) as QueueState;
    expect(editMatches(e, e.before, "a", null)).toBe(false);
    expect(editMatches(e, remote, "b", null)).toBe(false);
    expect(editMatches(e, remote, "a", null)).toBe(true);
    expect(editMatches(e, ops.reorderQueue(remote, 2, 3), "a", null)).toBe(false);
    expect(editMatches(e, { ...remote, queue: remote.queue.slice().reverse() }, "a", null)).toBe(false);
  });

  it("protege a ocorrência atual, propostas da Jam, DJ e extremos da lista", () => {
    const s = initial();
    expect(canEditQueue(s, 2, 4)).toBe(true);
    expect(canEditQueue(s, 0, null)).toBe(true);
    expect(canEditQueue(s, 1, null)).toBe(false);
    expect(canEditQueue(s, 2, 2)).toBe(false);
    expect(canEditQueue(s, 3, 1)).toBe(false);
    expect(canEditQueue(s, 3, 5)).toBe(false);
    expect(canEditQueue(s, 5, null)).toBe(false);
    s.queue[0] = makeSong(8, { jam_song: true });
    s.queue[1] = makeSong(9, { dj_clip: { theme: null, script: "Teste" } });
    for (const from of [2, 3]) {
      expect(canEditQueue(s, from, null)).toBe(false);
      expect(canEditQueue(s, from, 4)).toBe(false);
    }
  });
});
