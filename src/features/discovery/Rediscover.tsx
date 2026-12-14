import React, { useCallback, useMemo, useState } from "react";
import { AppState, PanResponder, Text, View, useWindowDimensions } from "react-native";
import { useFocusEffect, useIsFocused } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useLikedIds, useToggleLike } from "@/api/queries/likedSongs";
import { listRecentSongs, listTopSongs } from "@/api/queries/playEvents";
import { listSongsPage } from "@/api/queries/songs";
import { useAuthReady } from "@/auth/guard";
import { useSessionStore } from "@/auth/session";
import { withOfflineFallback, isOfflineNow } from "@/contracts/offlineFallback";
import { getTransport } from "@/contracts/transport";
import { songArtworkSource } from "@/domain/artwork";
import { formatArtists } from "@/domain/format";
import { LikeButton } from "@/features/player/LikeButton";
import { useSongAnalysis } from "@/features/viz/analysis";
import { getPlaybackView, usePlaybackView } from "@/remote/mirror";
import { useTheme } from "@/theme/provider";
import { ACCENT } from "@/theme/tokens";
import { ArtworkImage, useContainerWidth } from "@/ui";
import { Reveal } from "@/ui/motion";
import { PageState, useGutter } from "@/ui/page";
import { Action, Page, Progress } from "./Controls";
import { useDiscoveryCopy } from "./copy";
import { dailyPicks, personalSong, previewStart, type DailyPick } from "./model";
import { account, canPlayLocally, useLocalPlayback, usePreview } from "./usePreview";

const songsPage = withOfflineFallback(listSongsPage, "songs");
async function fetchPicks(owner: string, day: string) {
  const offline = isOfflineNow();
  const [library, recent, top] = await Promise.allSettled([
    songsPage({ order: "created_at:desc", page: 1, pageSize: 100 }),
    offline ? [] : listRecentSongs(100),
    offline ? [] : listTopSongs({ since: "30d", limit: 10 }),
  ]);
  if (account(useSessionStore.getState()) !== owner) return [];
  const anchor = top.status === "fulfilled" ? top.value.find(row =>
    row.song.album?.trim() && personalSong(row.song, owner))?.song : undefined;
  const siblings = anchor?.album ? await songsPage({ album: anchor.album, page: 1, pageSize: 100 }).catch(() => []) : [];
  const picks = dailyPicks(owner, day, Date.now(), recent.status === "fulfilled" ? recent.value : [],
    library.status === "fulfilled" ? library.value : [], anchor, siblings);
  if (!picks.length && library.status === "rejected") throw library.reason;
  return picks;
}

export default function Rediscover() {
  const owner = useSessionStore(account);
  const ready = useAuthReady();
  const focused = useIsFocused();
  const t = useDiscoveryCopy();
  const [day, setDay] = useState(() => new Date().toDateString());
  useFocusEffect(useCallback(() => {
    const refresh = () => setDay(new Date().toDateString());
    refresh();
    const sub = AppState.addEventListener("change", refresh);
    return () => sub.remove();
  }, []));
  const picks = useQuery({
    queryKey: ["discovery", owner, day, isOfflineNow()],
    queryFn: () => owner ? fetchPicks(owner, day) : [],
    enabled: focused && !!owner && ready,
    staleTime: Infinity,
    networkMode: "always",
  });
  return (
    <Page title={t.rediscover}>
      {picks.data?.length ? <Deck key={owner + day} picks={picks.data} /> :
        <PageState loading={!!owner && picks.isPending} error={picks.isError} onRetry={() => void picks.refetch()}
          empty={!owner || picks.isSuccess} emptyText={t.empty} />}
    </Page>
  );
}

function Deck({ picks }: { picks: DailyPick[] }) {
  const [index, setIndex] = useState(0);
  const { song, reason } = picks[index] ?? picks[0]!;
  const t = useDiscoveryCopy();
  const { tokens, scheme } = useTheme();
  const local = useLocalPlayback();
  const focused = useIsFocused();
  const analysis = useSongAnalysis(song.id, focused && local && !isOfflineNow());
  const sections = analysis.data?.status === "ready" ? analysis.data.data.sections : undefined;
  const { status, error, toggle, stop } = usePreview();
  const likes = useLikedIds();
  const like = useToggleLike();
  const liked = likes.data?.includes(song.id) ?? false;
  const queued = usePlaybackView(v => v.queue[v.queueOrder[v.queueIndex + 1] ?? -1]?.id === song.id);
  const empty = usePlaybackView(v => !v.song);
  const size = Math.min(380, Math.max(168, useWindowDimensions().height * 0.35), useContainerWidth() - 2 * useGutter());
  const move = useCallback((delta: number) => {
    stop();
    setIndex(i => (i + delta + picks.length) % picks.length);
  }, [stop, picks.length]);
  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) => picks.length > 1 && Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(dy) * 1.5,
    onPanResponderRelease: (_, { dx }) => { if (Math.abs(dx) > 48) move(dx < 0 ? 1 : -1); },
  }), [move, picks.length]);

  function select(full: boolean) {
    if (!canPlayLocally() || account(useSessionStore.getState()) !== song.user_id) return;
    stop(!full);
    const transport = getTransport();
    const v = getPlaybackView();
    if (!v.song) return transport.setQueue([song], 0);
    if (full && v.song.id === song.id) {
      transport.seek(0);
      transport.play();
      return;
    }
    const next = v.queueIndex + 1;
    if (v.queue[v.queueOrder[next] ?? -1]?.id !== song.id) transport.playNext(song);
    if (full && getPlaybackView().queue[getPlaybackView().queueOrder[next] ?? -1]?.id === song.id) {
      transport.setQueueIndex(next);
    }
  }

  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: tokens.mutedForeground, fontSize: 15 }}>{t.daily}</Text>
        <Text style={{ fontVariant: ["tabular-nums"], color: ACCENT[scheme].ink, fontWeight: "700" }}>0{index + 1} / 0{picks.length}</Text>
      </View>
      <Reveal key={song.id} distance={14} duration={350}>
        <View {...swipe.panHandlers} style={{ alignSelf: "center" }}>
          <ArtworkImage size={size} borderRadius={22} source={songArtworkSource(song)} songId={song.id} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 16, gap: 12 }}>
          <View style={{ flex: 1, gap: 3 }}>
            <Text numberOfLines={2} style={{ color: tokens.foreground, fontWeight: "800", fontSize: 25, letterSpacing: -0.75 }}>{song.title}</Text>
            <Text numberOfLines={1} style={{ color: tokens.mutedForeground, fontSize: 17 }}>{formatArtists(song)}</Text>
          </View>
          <LikeButton size={24} liked={liked} disabled={like.isPending} onPress={() => like.mutate({ songId: song.id, liked })} />
        </View>
        <Text numberOfLines={2} style={{ color: ACCENT[scheme].ink, marginTop: 9, fontSize: 14 }}>
          {reason.kind === "away" ? t.away(reason.days) : reason.kind === "album" ? t.album(reason.anchor) : t[reason.kind]}
        </Text>
      </Reveal>
      <View style={{ gap: 6 }}>
        <Progress progress={status?.progress ?? 0} />
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={{ color: tokens.mutedForeground, fontVariant: ["tabular-nums"], fontSize: 12 }}>
            0:{String(Math.floor(12 * (status?.progress ?? 0))).padStart(2, "0")}
          </Text>
          <Text style={{ color: tokens.mutedForeground, fontSize: 12 }}>0:12</Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 24 }}>
        {picks.length > 1 && <Action round={46} label={t.prev} icon="chevron-left" onPress={() => move(-1)} />}
        <Action round={68} label={status ? t.stop : t.listen} icon={status ? "pause" : "play"} busy={status?.loading}
          primary disabled={!local} onPress={() => toggle([{ song, start: previewStart(song.duration, 12, sections), seconds: 12 }])} />
        {picks.length > 1 && <Action round={46} label={t.next} icon="chevron-right" onPress={() => move(1)} />}
      </View>
      {local ? (
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}><Action label={t.full} icon="play" onPress={() => select(true)} /></View>
          {!empty && <View style={{ flex: 1 }}><Action label={queued ? t.queued : t.upNext}
            icon={queued ? "check" : "list-start"} disabled={queued} onPress={() => select(false)} /></View>}
        </View>
      ) : <Text style={{ color: tokens.mutedForeground }}>{t.unavailable}</Text>}
      {error && <Text accessibilityRole="alert" style={{ color: tokens.mutedForeground }}>{t.failed}</Text>}
    </>
  );
}
