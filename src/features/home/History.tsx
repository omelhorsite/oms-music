import React, { useMemo, useState, useSyncExternalStore } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRecentAlbums } from "@/api/queries/playEvents";
import { artistDisplayName, artistRouteSegment } from "@/domain/album";
import { useContentBottomPadding } from "@/features/shell/metrics";
import { useLocale, useT } from "@/i18n";
import { albumRoute, playlistRoute } from "@/lib/routes";
import { useTheme } from "@/theme/provider";
import { ArtworkImage, FilterPills } from "@/ui";
import { PageState, useGutter } from "@/ui/page";

import { useCreatePlaylist } from "@/api/queries/playlists";
import { getTransport } from "@/contracts/transport";
import { formatArtists, formatDuration } from "@/domain/format";
import { useSearchPlayback } from "@/features/search/playback";
import { useCastStore, isCasting } from "@/cast/store";
import { useJamStore } from "@/jam/store";
import { useDjStation } from "@/features/dj/station";
import { usePlaybackView } from "@/remote/mirror";
import { interruptedQueues, subscribeInterrupted } from "@/player/interrupted";
import { currentSongOf } from "@/player/queueOps";
import { ACCENT } from "@/theme/tokens";
import { haptics } from "@/lib/haptics";
import { useTimeline } from "./useTimeline";
import { playlistSeed, visibleListens, type Window } from "./timeline";
import { historyCopy } from "./historyCopy";

function PreviousSessions() {
  const local = usePlaybackView(v => !v.passive);
  const casting = useCastStore(isCasting);
  const jam = useJamStore(s => !!s.jam);
  const dj = useDjStation(s => s.active);
  const items = useSyncExternalStore(subscribeInterrupted, interruptedQueues, interruptedQueues);
  const { tokens } = useTheme();
  const copy = historyCopy[useLocale()];
  if (!items.length || !local || casting || jam || dj) return null;
  return (
    <View style={{ marginBottom: 16, gap: 6 }}>
      <Text accessibilityRole="header" style={{ fontWeight: "700", fontSize: 17, color: tokens.foreground }}>{copy.back}</Text>
      {items.map((entry, i) => {
        const song = currentSongOf(entry);
        if (!song) return null;
        return (
          <Pressable key={i} accessibilityRole="button"
            onPress={() => { if (getTransport().resumeInterrupted?.(entry)) haptics.tap(); }}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 12,
              backgroundColor: tokens.card, padding: 9, opacity: pressed ? 0.6 : 1 })}>
            <ArtworkImage size={44} nodeId={song.compressed_artwork_media_id ?? song.artwork_media_id} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: tokens.foreground, fontWeight: "600" }}>{song.title}</Text>
              <Text numberOfLines={1} style={{ color: tokens.mutedForeground }}>{formatArtists(song)}</Text>
            </View>
            <Text style={{ color: tokens.foreground }}>{formatDuration(entry.position)} · {entry.queueIndex + 1}/{entry.queue.length}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function History() {
  const t = useT();
  const locale = useLocale();
  const copy = historyCopy[locale];
  const top = useSafeAreaInsets().top;
  const { tokens } = useTheme();
  const [filter, setFilter] = useState<Window | "albums">("all");
  return (
    <View style={{ flex: 1, paddingTop: top + 8 }}>
      <Text accessibilityRole="header" style={{ color: tokens.foreground, marginLeft: 60, fontWeight: "700", fontSize: 24, lineHeight: 44 }}>
        {t("native.home.history")}
      </Text>
      <View>
        <FilterPills pills={([ "all", "today", "yesterday", "evening", "albums" ] as const).map(key => ({ key, label: copy[key] }))}
          activeKey={filter} onChange={key => setFilter(key as typeof filter)} />
      </View>
      {filter === "albums" ? <Albums /> : <Listens key={filter} filter={filter} />}
    </View>
  );
}

function Listens({ filter }: { filter: Window }) {
  const router = useRouter();
  const locale = useLocale();
  const t = useT();
  const copy = historyCopy[locale];
  const gutter = useGutter();
  const bottom = useContentBottomPadding();
  const { tokens, scheme } = useTheme();
  const query = useTimeline(filter);
  const [search, setSearch] = useState("");
  const create = useCreatePlaylist();
  const playback = useSearchPlayback();
  const rows = useMemo(() => visibleListens(query.data?.pages.flatMap(page => page.items) ?? [], search), [query.data, search]);
  const ids = useMemo(() => playlistSeed(rows), [rows]);
  const date = useMemo(() => new Intl.DateTimeFormat(locale === "pt" ? "pt-PT" : locale,
    { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" }), [locale]);
  const origins: Record<string, string> = { "oms-ios": "iOS", "oms-android": "Android", "oms-desktop": "Desktop", web: copy.web };
  const accent = { color: ACCENT[scheme].ink, fontWeight: "600" as const };
  const count = ids.length;
  return (
    <FlatList
      data={rows} keyExtractor={row => row.id}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingTop: 16, paddingHorizontal: gutter, paddingBottom: bottom + 12 }}
      refreshing={query.isRefetching} onRefresh={() => void query.refetch()}
      ListHeaderComponent={<View>
        {filter === "all" ? <PreviousSessions /> : null}
        <TextInput value={search} placeholder={copy.filter} accessibilityLabel={copy.filter} placeholderTextColor={tokens.mutedForeground}
          style={{ backgroundColor: tokens.card, borderRadius: 12, color: tokens.foreground, fontSize: 16, paddingHorizontal: 14, minHeight: 44 }}
          onChangeText={value => { setSearch(value); if (create.isError) create.reset(); }} />
        {query.data?.pages[0]?.grouped && <Text style={{ color: tokens.mutedForeground }}>{copy.legacy}</Text>}
        {count > 500 ? <Text style={{ color: tokens.mutedForeground, marginVertical: 10 }}>{copy.limit}</Text> : count > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 5 }}>
            <Text style={{ fontSize: 12, color: tokens.mutedForeground }}>{copy.visible} · {count}</Text>
            <Pressable accessibilityRole="button" disabled={create.isPending} style={{ justifyContent: "center", minHeight: 44 }}
              onPress={() => create.mutate({ name: t("native.home.history") + " · " + date.format(new Date(rows[rows.length-1].played_at)), songIds: ids },
                { onSuccess: playlist => router.push(playlistRoute(playlist.id)) })}>
              <Text style={accent}>{create.isPending ? "…" : copy.save}</Text>
            </Pressable>
          </View>
        ) : null}
        {create.isError && <Text accessibilityRole="alert" style={{ color: tokens.foreground }}>{copy.failed}</Text>}
      </View>}
      ListEmptyComponent={<PageState loading={query.isPending} error={query.isError} onRetry={() => void query.refetch()}
        empty={!query.isPending && !query.isError} emptyText={copy.empty} />}
      ListFooterComponent={query.hasNextPage ? <Pressable disabled={query.isFetching} accessibilityRole="button"
        style={{ paddingVertical: 18, alignItems: "center" }} onPress={() => void query.fetchNextPage()}>
        <Text style={accent}>{query.isFetchingNextPage ? "…" : query.isFetchNextPageError ? t("native.common.retry") : copy.more}</Text>
      </Pressable> : null}
      renderItem={({ item, index }) => (
        <Pressable accessibilityRole="button" onPress={() => {
          if (!playback.canPlayResults) return playback.playSong(item.song);
          haptics.tap();
          getTransport().setQueue(rows.map(row => row.song).reverse(), rows.length - 1 - index, { shuffle: false });
        }} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}>
          <ArtworkImage size={54} nodeId={item.song.compressed_artwork_media_id ?? item.song.artwork_media_id} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: tokens.foreground, fontSize: 16, fontWeight: "600" }} numberOfLines={1}>{item.song.title}</Text>
            <Text numberOfLines={1} style={{ color: tokens.mutedForeground }}>{formatArtists(item.song)}</Text>
            <Text style={{ color: tokens.mutedForeground, fontSize: 12 }}>
              {[date.format(new Date(item.played_at)), item.source && origins[item.source]].filter(Boolean).join(" · ")}
            </Text>
          </View>
        </Pressable>
      )}
    />
  );
}

function Albums() {
  const recent = useRecentAlbums(48);
  const t = useT();
  const router = useRouter();
  const gutter = useGutter();
  const { tokens } = useTheme();
  const bottom = useContentBottomPadding();
  return (
      <FlatList
        data={recent.data}
        keyExtractor={(row) => JSON.stringify([row.album, artistRouteSegment(row.artist), row.last_played_at])}
        contentContainerStyle={{ paddingTop: 10, paddingHorizontal: gutter, paddingBottom: bottom + 12 }}
        refreshing={recent.isRefetching}
        onRefresh={() => void recent.refetch()}
        ListEmptyComponent={<PageState loading={recent.isPending} error={recent.isError} onRetry={() => void recent.refetch()}
          empty={!recent.isPending && !recent.isError} emptyText={t("components.music.Rewind.emptyTitle")} />}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(albumRoute(artistRouteSegment(item.artist), item.album))}
            accessibilityRole="button" style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6, opacity: pressed ? 0.6 : 1 })}>
            <ArtworkImage size={54} nodeId={item.artwork_media_id} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: tokens.foreground, fontWeight: "600", fontSize: 16 }}>{item.album ?? t("components.music.Home.unknownAlbum")}</Text>
              <Text numberOfLines={1} style={{ color: tokens.mutedForeground, marginTop: 4 }}>{artistDisplayName(item.artist) ?? t("components.music.Home.unknownArtist")}</Text>
            </View>
          </Pressable>
        )}
      />
  );
}
