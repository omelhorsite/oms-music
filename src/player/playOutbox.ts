import type { SongId } from "@/domain/ids";

export interface PendingPlay {
  event_id: string;
  song_id: SongId;
  played_at: string;
  source: string;
}
interface Receipt {
  event_id: string;
  status: "created" | "deduped" | "not_found" | "invalid";
}

export interface PlayStorage {
  read: (user: string) => PendingPlay[];
  write: (user: string, rows: PendingPlay[]) => void;
}

/** Persist before sending. A retry must reuse both the id and listening time. */
export function createPlayOutbox(
  storage: PlayStorage,
  activeUser: () => string | null,
  send: (user: string, batch: PendingPlay[]) => Promise<{ events: Receipt[] }>,
) {
  const running = new Map<string, Promise<void>>();
  const drain = async (user: string) => {
    let acknowledged: Set<string> | undefined;
    while (activeUser() === user) {
      const batch = storage.read(user).slice(0, 50);
      if (!batch.length) return;
      // Some storage adapters fail silently. Back off instead of hammering the API.
      if (batch.some((play) => acknowledged?.has(play.event_id))) throw new Error("Play receipts not persisted");
      const response = await send(user, batch);
      const submitted = new Set(batch.map((p) => p.event_id));
      // A deleted song or an expired timestamp cannot succeed on retry.
      const done = new Set(response.events.filter((r) =>
        submitted.has(r.event_id) && ["created", "deduped", "not_found", "invalid"].includes(r.status),
      ).map((r) => r.event_id));
      if (!done.size) throw new Error("Missing play receipts");
      // More events can arrive during the request, including in another tab.
      acknowledged = done;
      storage.write(user, storage.read(user).filter((p) => !done.has(p.event_id)));
    }
  };
  return {
    add(user: string, play: PendingPlay) {
      storage.write(user, [...storage.read(user), play]);
    },
    flush(): Promise<void> {
      const user = activeUser();
      if (!user) return Promise.resolve();
      const existing = running.get(user);
      if (existing) return existing;
      const job = drain(user).finally(() => running.delete(user));
      running.set(user, job);
      return job;
    },
  };
}
