/** A sync preference survives connection failures. The library badge means
 * all tracks can actually play offline. Re-evaluate only on status changes
 * and only wake the library when a collection crosses that boundary. */
export type CollectionMembers = ReadonlyMap<string, readonly string[]>;

export const completedCollections = (
  members: CollectionMembers,
  isDone: (id: string) => boolean,
): ReadonlySet<string> => {
  const keys = new Set<string>();
  for (const [key, ids] of members) {
    if (ids.length && ids.every(isDone)) keys.add(key);
  }
  return keys;
};

export const completedStore = (
  readMembers: () => CollectionMembers,
  isDone: (id: string) => boolean,
  subscribeStatus: (cb: () => void) => () => void,
) => {
  let snapshot: ReadonlySet<string> = new Set();
  return {
    read: () => snapshot,
    subscribe: (changed: () => void) => {
      // Read the membership once on subscription, never per row, per render
      // or per file. A new membership creates a new store.
      const members = readMembers();
      const update = () => {
        const next = completedCollections(members, isDone);
        if (next.size === snapshot.size && [...next].every((key) => snapshot.has(key))) return;
        snapshot = next;
        changed();
      };
      update();
      return members.size ? subscribeStatus(update) : () => {};
    },
  };
};
