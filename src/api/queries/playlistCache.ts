import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import type { PlaylistId } from "@/domain/ids";
import type { Playlist } from "@/domain/playlist";
import { keys } from "../queryKeys";

type List = Playlist[] | InfiniteData<Playlist[]>;
const lists = { queryKey: [...keys.playlists.all, "list"] };

// Home and Library cache arrays. Search flattens only in the observer, so
// the same prefix also contains InfiniteData, even after leaving Search.
export function editPlaylistLists(client: QueryClient, id: PlaylistId, patch?: Partial<Playlist>) {
  const undo: (() => void)[] = [];
  const edit = (rows: Playlist[]) => {
    if (!rows.some((item) => item.id === id)) return rows;
    return patch
      ? rows.map((item) => item.id === id ? { ...item, ...patch } : item)
      : rows.filter((item) => item.id !== id);
  };
  for (const [key, previous] of client.getQueriesData<List>(lists)) {
    if (!previous) continue;
    let next: List;
    if (Array.isArray(previous)) {
      next = edit(previous);
      if (next === previous) continue;
    } else {
      const pages = previous.pages.map(edit);
      if (pages.every((page, i) => page === previous.pages[i])) continue;
      next = { ...previous, pages };
    }
    const written = client.setQueryData<List>(key, next);
    undo.push(() => {
      // A newer fetch, another edit or a logout wins over this rollback.
      if (client.getQueryData(key) === written) client.setQueryData(key, previous);
    });
  }
  return () => undo.forEach((restore) => restore());
}

/** Reuse the largest unfiltered preview without marking a partial list fresh. */
export function playlistPreview(client: QueryClient, limit?: number): Playlist[] | undefined {
  let best: Playlist[] | undefined;
  for (const [key, rows] of client.getQueriesData<List>(lists)) {
    const filters = key[2];
    if (!Array.isArray(rows) || !filters || typeof filters !== "object" || "search" in filters) continue;
    if ("scope" in filters && filters.scope === "all") return limit == null ? rows : rows.slice(0, limit);
    if (!best || best.length < rows.length) best = rows;
  }
  if (!best?.length) return undefined;
  return limit == null ? best : best.slice(0, limit);
}
