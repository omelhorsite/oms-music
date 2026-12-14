import type { PlaylistOrder } from "@/api/queries/playlistOrder";
import type { Song } from "@/domain/song";
import { shuffleArray } from "@/player/queueOps";

/** Sample without replacement from the entire revision. Request only the
 * first few titles before playing. Double each subsequent group to bound
 * queue snapshots, with at most two short query strings in flight. */
export function fastShuffle(
  order: PlaylistOrder | null,
  visible: Song[],
  load: (ids: number[]) => Promise<Song[]>,
  current: () => boolean,
  rng = Math.random,
) {
  if (!order?.song_ids.length || !visible.every((s, i) => order.song_ids[i] === s.id)) return null;
  const ids = order.song_ids;
  const shuffled = shuffleArray(ids, rng);
  const known = new Map<number, Song>(visible.map(song => [song.id, song]));
  const sampled = new Set<number>();
  let count = 0;
  async function fetchGroup(batch: number[]): Promise<void> {
    const songs = await load(batch);
    if (!current()) return;
    const byId = new Map<number, Song>(songs.map(song => [song.id, song]));
    if (songs.length !== batch.length || !batch.every(id => byId.has(id))) {
      throw new Error("Missing playlist songs");
    }
    for (const id of batch) known.set(id, byId.get(id)!);
  }
  return {
    more: () => count < ids.length,
    async next(): Promise<Song[] | null> {
      const end = Math.min(ids.length, count ? Math.max(200, count * 2) : 12);
      const group = shuffled.slice(count, end);
      const missing = group.filter(id => !known.has(id));
      for (let i = 0; i < missing.length; i += 200) {
        if (!current()) return null;
        const batch = missing.slice(i, i + 200);
        const first = fetchGroup(batch.slice(0, 100));
        await Promise.all([first, batch.length > 100 && fetchGroup(batch.slice(100))]);
      }
      if (!current()) return null;
      group.forEach(id => sampled.add(id));
      count = end;
      // The engine randomizes only the new group, preserving the previous
      // playback order and the full canonical order behind it.
      return ids.filter(id => sampled.has(id)).map(id => known.get(id)!);
    },
  };
}
