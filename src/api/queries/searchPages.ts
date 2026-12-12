import { useInfiniteQuery, type InfiniteData, type QueryKey } from "@tanstack/react-query";
import { useAuthReady } from "@/auth/guard";
import { rankByMatch } from "@/domain/rank";
import { guardedQueryFn } from "./common";

const flatten = <T>(data: InfiniteData<T[]>) => data.pages.flat();

/** Suggestions share page one with the results screen. Keep the order of
 * earlier pages stable when the user explicitly asks for more results. */
export function useSearchPages<T>(
  key: QueryKey,
  term: string,
  enabled: boolean,
  fetch: (page: number, size: number) => Promise<T[]>,
  name: (item: T) => string | null,
  size = 20,
) {
  const ready = useAuthReady();
  return useInfiniteQuery({
    queryKey: [...key, "pages"],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => guardedQueryFn([...key, "page", pageParam], async () =>
      rankByMatch(await fetch(pageParam, size), term, name),
    )(),
    getNextPageParam: (last, _all, page) => last.length === size ? page + 1 : undefined,
    select: flatten<T>,
    enabled: ready && enabled && term.length > 0,
  });
}
