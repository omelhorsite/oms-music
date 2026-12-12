/**
 * Mix hooks (FR-25, FR-121). Server caches 24h/user - no fake refresh UX.
 * Slugs contain ":" (the SDK URL-encodes them). 404 on a rotated slug means
 * refetch the list.
 *
 * O SDK tipa `songs` como `MusicSongPayload[]`, mas o servidor serializa cada
 * música com o SongBlueprint inteiro (lacuna do SDK): cast para o domínio.
 */
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { oms } from "../oms";
import { keys } from "../queryKeys";
import { guardedQueryFn } from "./common";
import { useAuthReady } from "@/auth/guard";
import { useSessionStore } from "@/auth/session";
import { isOfflineNow, withOfflineFallback } from "@/contracts/offlineFallback";
import type { Mix, MixSummary } from "@/domain/mixes";
import { momentMix, momentSummary } from "./mixesMoment";
import { listRecentSongs, listTopSongs } from "./playEvents";
import { listSongsPage } from "./songs";

export const listMixes = (): Promise<MixSummary[]> =>
  oms().music.playlists.mixes.list() as Promise<MixSummary[]>;

export const getMix = (slug: string): Promise<Mix> =>
  oms().music.playlists.mixes.get(slug) as Promise<Mix>;

const sample = withOfflineFallback(listSongsPage, "songs");

async function getMomentMix(owner: string, openedAt: Date): Promise<Mix> {
  const library = sample({ random: true, page: 1, pageSize: 100 });
  if (isOfflineNow()) return momentMix(owner, openedAt, [], [], await library);
  const [recent, top, songs] = await Promise.allSettled([
    listRecentSongs(100), listTopSongs({ since: "30d", limit: 100 }), library,
  ]);
  const mix = momentMix(owner, openedAt,
    recent.status === "fulfilled" ? recent.value : [],
    top.status === "fulfilled" ? top.value : [],
    songs.status === "fulfilled" ? songs.value : [],
  );
  // A partial response can still make a useful mix. Don't call an outage
  // an empty library when there weren't enough results to do so.
  if (!mix.songs.length) {
    for (const result of [recent, top, songs]) if (result.status === "rejected") throw result.reason;
  }
  return mix;
}

export const useMixes = (enabled = true) => {
  const authReady = useAuthReady();
  const key = keys.mixes.list;
  return useQuery({
    queryKey: key,
    queryFn: guardedQueryFn(key, () => listMixes()),
    enabled: authReady && enabled,
    staleTime: 10 * 60 * 1000,
  });
};

/** 404 on a rotated slug: the screen refetches the list and goes home. */
export const useMix = (slug: string | null, enabled = true) => {
  const authReady = useAuthReady();
  const local = slug === momentSummary.slug;
  const owner = useSessionStore((s) => !s.verifying && s.status === "authed" ? s.user?.id ?? s.session?.user_id : undefined);
  // Keep the order stable while scrolling across the hour. Reopening the
  // page gets the new local hour, including after travel.
  const [openedAt] = useState(() => new Date());
  const key = local
    ? ["mixes", "moment", owner, openedAt.toDateString(), openedAt.getHours(), openedAt.getTimezoneOffset(), isOfflineNow()]
    : keys.mixes.detail(slug ?? "");
  return useQuery({
    queryKey: key,
    queryFn: guardedQueryFn(key, () => local ? getMomentMix(owner!, openedAt) : getMix(slug as string)),
    enabled: authReady && enabled && !!slug && (!local || !!owner),
    ...(local ? { networkMode: "always" as const, gcTime: 30 * 60 * 1000, refetchOnReconnect: false } : {}),
    staleTime: 10 * 60 * 1000,
  });
};
