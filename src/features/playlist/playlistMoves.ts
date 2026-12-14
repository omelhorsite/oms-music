import type { PlaylistMove, PlaylistOrder } from "@/api/queries/playlistOrder";
import { isApiError } from "@/domain/api";
import type { PlaylistSong } from "@/domain/playlist";

export type MoveNotice = "moved" | "undone" | "changed" | "unavailable" | "failed";

interface MoveDeps {
  read(): { ids: number[]; full: boolean } | null;
  write(ids: number[]): void;
  order(): Promise<PlaylistOrder | null>;
  move(body: PlaylistMove): Promise<{ revision: string }>;
  legacy(ids: number[]): Promise<unknown>;
  current(): boolean;
  refresh(): void;
  notify(notice: MoveNotice | null): void;
}

interface Edit {
  before: number[];
  after: number[];
  full: boolean;
  from: number;
  to: number;
  undo?: PlaylistOrder;
}

const startsWith = (ids: number[], prefix: number[]) => prefix.every((id, i) => ids[i] === id);

/** Keep the page boundaries, join ids and positions, even if a new page
 * arrived between the optimistic update and a rollback. */
export function reorderPages(pages: PlaylistSong[][], ids: number[]): PlaylistSong[][] {
  const rows = pages.flat().slice(0, ids.length);
  const byId = new Map<number, PlaylistSong>(rows.map(row => [row.song_id, row]));
  if (byId.size !== ids.length || !ids.every(id => byId.has(id))) return pages;
  let index = 0;
  return pages.map(page => page.map(row => {
    const next = byId.get(ids[index++]);
    return next && next !== row ? { ...next, position: row.position } : row;
  }));
}

/** One writer per playlist screen. An edit is expressed against the result
 * of the previous gesture, so after a failed write its dependents must go too. */
export function playlistMoves(deps: MoveDeps) {
  const pending: Edit[] = [];
  let undo: Edit | undefined;

  function fail(reason: MoveNotice) {
    const latest = pending.at(-1);
    const first = pending[0];
    pending.length = 0;
    undo = undefined;
    if (!deps.current()) return;
    if (latest && startsWith(deps.read()?.ids ?? [], latest.after)) deps.write(first.before);
    deps.notify(reason);
    if (reason !== "unavailable") deps.refresh();
  }

  async function drain() {
    try {
      let order = pending[0].undo ?? await deps.order();
      while (pending.length && deps.current()) {
        const { from, to, before, after, full, undo: inverse } = pending[0];
        if (!startsWith(deps.read()?.ids ?? [], pending.at(-1)!.after)) return fail("changed");
        if (order) {
          if (!startsWith(order.song_ids, before) || (full && before.length !== order.song_ids.length)) {
            return fail("changed");
          }
          // At the last *visible* position the anchor is the first hidden
          // song. null means the end of the actual playlist only.
          const { revision } = await deps.move({
            song_id: before[from],
            before_song_id: after[to + 1] ?? order.song_ids[after.length] ?? null,
            revision: order.revision,
          });
          if (!revision || typeof revision !== "string") return fail("failed");
          order = { revision, song_ids: after.concat(order.song_ids.slice(after.length)) };
          undo = inverse ? undefined : { before: after, after: before, from: to, to: from, full, undo: order };
        } else {
          if (!full) return fail("unavailable");
          await deps.legacy(after);
        }
        pending.shift();
        if (!pending.length && deps.current()) {
          if (!startsWith(deps.read()?.ids ?? [], after)) return fail("changed");
          deps.notify(inverse ? "undone" : "moved");
        }
      }
    } catch (error) {
      fail(isApiError(error) && error.status === 409 ? "changed" : "failed");
    }
  }

  function enqueue(edit: Edit) {
    undo = undefined;
    deps.notify(null);
    deps.write(edit.after);
    pending.push(edit);
    if (pending.length === 1) return drain();
  }

  return {
    move(from: number, to: number, visible: number[]) {
      const current = deps.read();
      if (!current || !deps.current() || from === to || !visible[from] || !visible[to]) return;
      if (current.ids.length !== visible.length || !startsWith(current.ids, visible)) return;
      const after = visible.slice();
      after.splice(to, 0, ...after.splice(from, 1));
      return enqueue({ before: visible, after, from, to, full: current.full });
    },
    canUndo: () => !!undo,
    undo() {
      if (!undo || pending.length || !deps.current()) return;
      if (!startsWith(deps.read()?.ids ?? [], undo.before)) return fail("changed");
      return enqueue(undo);
    },
  };
}
