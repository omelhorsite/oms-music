import { useInfiniteQuery } from "@tanstack/react-query";
import { useAuthReady } from "@/auth/guard";
import { useSessionStore } from "@/auth/session";
import { oms } from "@/api/oms";
import { listRecentSongs } from "@/api/queries/playEvents";
import { guardedQueryFn } from "@/api/queries/common";
import { isApiError } from "@/domain/api";
import { bounds, type Timeline, type Window } from "./timeline";

export function useTimeline(filter: Window) {
  const authed = useAuthReady();
  const owner = useSessionStore(s => s.user?.id ?? s.session?.user_id);
  const range = bounds(filter, new Date());
  const key = ["playEvents", "timeline", owner, range];
  return useInfiniteQuery({
    queryKey: key,
    enabled: authed && !!owner,
    initialPageParam: null as string | null,
    getNextPageParam: (last: Timeline) => last.cursor ?? undefined,
    queryFn: ({ pageParam, signal }) => guardedQueryFn(key, async (): Promise<Timeline> => {
      try {
        return await oms().http.get<Timeline>("/play_events/timeline", {
          signal, retry: false, query: { ...range, limit: 75, ...(pageParam ? { cursor: pageParam } : {}) },
        });
      } catch (e) {
        if (pageParam || !isApiError(e) || ![404,405,501].includes(e.status)) throw e;
        const recent = await listRecentSongs(100);
        return {
          cursor: null, grouped: true,
          items: recent.filter(({ last_played_at: at }) => (!range.from || Date.parse(at) >= Date.parse(range.from)) &&
            (!range.until || Date.parse(at) < Date.parse(range.until)))
            .map(({ song, last_played_at }) => ({ id: String(song.id), song, played_at: last_played_at, source: null })),
        };
      }
    })(),
  });
}
