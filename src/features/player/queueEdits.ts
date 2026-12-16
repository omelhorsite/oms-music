import type { JamId } from "@/domain/ids";
import type { QueueState } from "@/domain/playback";
import { isDjClip } from "@/domain/song";
import { removeFromQueue, reorderQueue } from "@/player/queueOps";

/** Visible positions throughout. A null destination means removal. */
export interface QueueEdit {
  before: QueueState;
  after: QueueState;
  from: number;
  to: number | null;
  message: string;
  device: string | null;
  jamId: JamId | null;
}

export const canEditQueue = (state: QueueState, from: number, to: number | null): boolean => {
  const song = state.queue[state.queueOrder[from] ?? -1];
  if (!song || song.jam_song || isDjClip(song) || from === state.queueIndex) return false;
  if (to == null) return true;
  return from > state.queueIndex && to > state.queueIndex && from !== to &&
    Number.isInteger(to) && to < state.queueOrder.length;
};

/** A controller receives freshly decoded snapshots. Wait until the same
 * device has published the complete expected edit before enabling Undo. */
export const editMatches = (
  edit: QueueEdit, current: QueueState, device: string | null, jamId: JamId | null,
): boolean => {
  const { after } = edit;
  if (edit.device !== device || edit.jamId !== jamId ||
    current.queueIndex !== after.queueIndex || current.shuffle !== after.shuffle) return false;
  if (!device) return current.queue === after.queue && current.queueOrder === after.queueOrder;
  return current.queue.length === after.queue.length &&
    current.queueOrder.length === after.queueOrder.length &&
    current.queueOrder.every((n, i) => n === after.queueOrder[i]) &&
    current.queue.every((song, i) => song.id === after.queue[i]?.id);
};

export const projectedEdit = (before: QueueState, from: number, to: number | null): QueueState =>
  to == null ? removeFromQueue(before, from) : reorderQueue(before, from, to);

/** Keep only contiguous local edits. No copying song arrays, no per-edit
 * queue serialisation, and a bound even if the user never stops editing. */
export const appendEdit = (history: QueueEdit[], edit: QueueEdit): QueueEdit[] => {
  const previous = history.at(-1);
  return !edit.device && previous && editMatches(previous, edit.before, edit.device, edit.jamId)
    ? [...history.slice(-4), edit] : [edit];
};

export const afterUndo = (history: QueueEdit[], current: QueueState): QueueEdit[] => {
  const previous = history.at(-2);
  return previous ? [...history.slice(0, -2), { ...previous, after: current }] : [];
};
