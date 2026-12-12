/**
 * «Agora», «A seguir» e «Já ouvidas» (auditoria 2026-12-12, melhoria 04):
 * o activo é o do cursor mesmo com duplicados, os índices das secções voltam
 * aos índices visíveis do transporte, e «Desfazer» repõe a faixa e o cursor.
 */
import { describe, expect, it } from "bun:test";
import type { QueueState } from "@/domain/playback";
import * as ops from "@/player/queueOps";
import { makeSong } from "@/player/__tests__/fakes";
import {
  hoursMinutes,
  recentHistory,
  remainingSeconds,
  removedEntry,
  splitQueue,
  undoPlan,
  upcomingToVisible,
  visibleQueue,
} from "../queueSections";

const A = makeSong(1);
const B = makeSong(2);
const C = makeSong(3);

const stateOf = (songs = [A, B, A, C], index = 2): QueueState => ({
  queue: songs,
  queueOrder: ops.identityOrder(songs.length),
  queueIndex: index,
  shuffle: false,
});

describe("splitQueue", () => {
  it("marca só a ocorrência do cursor numa fila com duplicados", () => {
    const s = stateOf();
    const sections = splitQueue(visibleQueue(s.queue, s.queueOrder), s.queueIndex);
    expect(sections.current).toEqual({ song: A, visibleIndex: 2 });
    // O primeiro A ficou para trás e não é o activo.
    expect(sections.history).toEqual([A, B]);
    expect(sections.upcoming).toEqual([C]);
    expect(sections.upcomingStart).toBe(3);
    expect(sections.total).toBe(4);
  });

  it("segue a ordem visível com o aleatório ligado", () => {
    const queue = [A, B, C];
    const sections = splitQueue(visibleQueue(queue, [2, 0, 1]), 0);
    expect(sections.current?.song).toBe(C);
    expect(sections.upcoming).toEqual([A, B]);
    expect(sections.history).toEqual([]);
  });

  it("fila vazia e cursor fora do intervalo", () => {
    expect(splitQueue([], 3).current).toBeNull();
    const clamped = splitQueue([A, B], 9);
    expect(clamped.current).toEqual({ song: B, visibleIndex: 1 });
    expect(clamped.upcoming).toEqual([]);
  });

  it("ignora entradas da ordem sem música (snapshot remoto incompleto)", () => {
    expect(visibleQueue([A, B], [1, 5, 0])).toEqual([B, A]);
  });
});

describe("índices das secções", () => {
  it("«A seguir» devolve índices visíveis que o transporte toca", () => {
    const s = stateOf([A, B, A, C, B], 1);
    const sections = splitQueue(visibleQueue(s.queue, s.queueOrder), s.queueIndex);
    // Tocar na segunda linha de «A seguir» (C) salta para o índice visível 3.
    const target = upcomingToVisible(sections, 1);
    expect(target).toBe(3);
    expect(ops.currentSongOf(ops.setQueueIndex(s, target))).toBe(C);
  });

  it("arrastar dentro de «A seguir» mexe as posições certas e não muda a faixa activa", () => {
    const s = stateOf([A, B, A, C, B], 1);
    const sections = splitQueue(visibleQueue(s.queue, s.queueOrder), s.queueIndex);
    const moved = ops.reorderQueue(
      s,
      upcomingToVisible(sections, 2),
      upcomingToVisible(sections, 0),
    );
    expect(visibleQueue(moved.queue, moved.queueOrder)).toEqual([A, B, B, A, C]);
    expect(moved.queueIndex).toBe(1);
    expect(ops.currentSongOf(moved)).toBe(B);
  });

  it("«Já ouvidas» recolhidas mostram só as mais recentes com o índice certo", () => {
    const songs = Array.from({ length: 10 }, (_, i) => makeSong(i + 1));
    const sections = splitQueue(songs, 8);
    const { entries, hidden } = recentHistory(sections, 3);
    expect(hidden).toBe(5);
    expect(entries.map((e) => e.visibleIndex)).toEqual([5, 6, 7]);
    expect(entries.map((e) => e.song.id)).toEqual([6, 7, 8] as never);
    expect(recentHistory(sections, 50).hidden).toBe(0);
  });
});

describe("remainingSeconds", () => {
  it("soma o resto da actual e as seguintes", () => {
    const sections = splitQueue([A, B, C], 0);
    expect(remainingSeconds(sections, 50, 200)).toBe(150 + 200 + 200);
  });

  it("usa a duração da música quando o leitor ainda não a sabe", () => {
    const sections = splitQueue([A, B], 0);
    expect(remainingSeconds(sections, 0, 0)).toBe(400);
  });

  it("é null com dados incompletos", () => {
    const noDuration = makeSong(9, { duration: 0 });
    expect(remainingSeconds(splitQueue([A, noDuration], 0), 0, 200)).toBeNull();
    const clip = makeSong(10, { dj_clip: true } as never);
    expect(remainingSeconds(splitQueue([A, clip], 0), 0, 200)).toBeNull();
    expect(remainingSeconds(splitQueue([], 0), 0, 0)).toBeNull();
  });

  it("hoursMinutes arredonda ao minuto", () => {
    expect(hoursMinutes(0)).toEqual({ hours: 0, minutes: 0 });
    expect(hoursMinutes(20)).toEqual({ hours: 0, minutes: 1 });
    expect(hoursMinutes(3 * 3600 + 29 * 60 + 40)).toEqual({ hours: 3, minutes: 30 });
  });
});

describe("Desfazer a remoção", () => {
  const roundTrip = (s: QueueState, visibleIndex: number): QueueState => {
    const visible = visibleQueue(s.queue, s.queueOrder);
    const removed = removedEntry(visible[visibleIndex]!, visibleIndex, visible.length);
    let next = ops.removeFromQueue(s, visibleIndex);
    const plan = undoPlan(removed, next.queueOrder.length);
    expect(plan).not.toBeNull();
    next = ops.addToQueue(next, plan!.add);
    return ops.reorderQueue(next, plan!.from, plan!.to);
  };

  it("repõe uma faixa seguinte no mesmo sítio", () => {
    const s = stateOf([A, B, A, C, B], 1);
    const back = roundTrip(s, 3);
    expect(visibleQueue(back.queue, back.queueOrder)).toEqual([A, B, A, C, B]);
    expect(back.queueIndex).toBe(1);
  });

  it("repõe uma faixa já ouvida e o cursor", () => {
    const s = stateOf([A, B, A, C, B], 3);
    const back = roundTrip(s, 0);
    expect(visibleQueue(back.queue, back.queueOrder)).toEqual([A, B, A, C, B]);
    expect(back.queueIndex).toBe(3);
    expect(ops.currentSongOf(back)).toBe(C);
  });

  it("repõe a última", () => {
    const s = stateOf([A, B, C], 0);
    const back = roundTrip(s, 2);
    expect(visibleQueue(back.queue, back.queueOrder)).toEqual([A, B, C]);
  });

  it("repõe com o aleatório ligado", () => {
    const s: QueueState = { queue: [A, B, C, A], queueOrder: [3, 1, 0, 2], queueIndex: 2, shuffle: true };
    const before = visibleQueue(s.queue, s.queueOrder);
    for (const i of [0, 1, 3]) {
      const back = roundTrip(s, i);
      expect(visibleQueue(back.queue, back.queueOrder)).toEqual(before);
      expect(back.queueIndex).toBe(2);
    }
  });

  it("não faz nada se a fila mudou entretanto", () => {
    const removed = removedEntry(B, 1, 4);
    expect(undoPlan(removed, 3)).not.toBeNull();
    expect(undoPlan(removed, 2)).toBeNull();
    expect(undoPlan(removed, 4)).toBeNull();
  });
});
