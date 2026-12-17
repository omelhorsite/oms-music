import React, { memo, useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Image, Platform, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useFocusEffect, useRouter, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMixes } from "@/api/queries/mixes";
import { momentSummary } from "@/api/queries/mixesMoment";
import { useRecentAlbums, useTopArtists } from "@/api/queries/playEvents";
import { usePlaylists } from "@/api/queries/playlists";
import { useRandomAlbums } from "@/api/queries/songs";
import { artistDisplayName, artistRouteSegment } from "@/domain/album";
import { artistImageSource, playlistArtworkSource, type ArtworkSource } from "@/domain/artwork";
import { useContentBottomPadding } from "@/features/shell/metrics";
import { HeaderAvatar } from "@/features/shell/HeaderAvatar";
import { useSessionStore } from "@/auth/session";
import { CreatePlaylistDialog } from "@/features/playlists/CreatePlaylistDialog";
import { DiscoveryLinks } from "@/features/discovery/Links";
import { SpotlightCard } from "./SpotlightCard";
import { spotlightAlbums } from "./spotlight";
import { kvGetJson, kvSetJson } from "@/db/kv";
import { accountKey } from "@/lib/accountScope";
import { useTabScrollToTop } from "@/features/shell/useTabScrollToTop";
import { useT } from "@/i18n";
import { mixStampText, mixTitle } from "@/i18n/mixLabels";
import { hiddenByCollectionPlay } from "@/lib/albumPlayMarks";
import { getAlbumPlayMarks, subscribeAlbumPlayMarks } from "@/lib/playContext";
import { getRecentCollections, subscribeRecentCollections } from "@/lib/recentCollections";
import { albumRoute, artistRadioRoute, artistRoute, djRoute, mixRoute, playlistRoute } from "@/lib/routes";
import { useTheme } from "@/theme/provider";
import {
  ArtworkImage,
  artworkSourceUri,
  Icon,
  MixTileArtwork,
  Skeleton,
  useContainerWidth,
  type TopTileItem,
} from "@/ui";
import { PressableScale, Reveal, useReducedMotion } from "@/ui/motion";
import { ListRow, PageState, SectionLabel, useGutter } from "@/ui/page";
import { ArtCard, ArtRail, useCardWidth } from "./artRail";
import { useFriendsStripActive, useFriendsStripSlot } from "./friendsSlot";

const QUICK_GRID_ITEMS = 4;
const RECENT_ALBUMS_LIMIT = 12;
const GRID_GAP = 12;
const GRID_ROW = 46;

const nodeArtwork = (nodeId: string | null | undefined): ArtworkSource =>
  nodeId ? { kind: "node", nodeId } : { kind: "placeholder" };

/**
 * A fila dos amigos a ouvir (FR-29): o Início decide ONDE fica, o WP10 o
 * que mostra. Nada aparece enquanto o slot não estiver registado e activo.
 */
const FriendsStrip = () => {
  const slot = useFriendsStripSlot();
  const active = useFriendsStripActive(slot);
  if (!slot || !active) return null;
  const Content = slot.Component;
  return <Content />;
};

/** Secções em cascata (Reveal à mão: o `entering` ficava invisível na web). */
const Section = ({ order, children }: { order: number; children: React.ReactNode }) => (
  <Reveal order={order} step={50}>
    {children}
  </Reveal>
);

const QuickTile = memo(function QuickTile({ item, width, pin, pinned }: { item: TopTileItem; width: number; pin: () => void; pinned: boolean }) {
  const { tokens } = useTheme();
  const t = useT();
  return (
    <PressableScale
      onPress={item.onPress}
      onLongPress={item.key === "liked" ? undefined : pin}
      accessibilityHint={item.key === "liked" ? undefined : t(pinned ? "native.home.unpin" : "native.home.pin")}
      accessibilityRole="button"
      accessibilityLabel={item.title}
      // Ronda 2: sem a caixa cinzenta: a capa
      // e o nome ao lado, mais nada.
      style={{
        width,
        height: GRID_ROW,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
      }}
    >
      <ArtworkImage source={item.artwork?.kind === "placeholder" ? { kind: "initials", name: item.title } : item.artwork} size={GRID_ROW} shape="rounded" />
      <Text
        numberOfLines={2}
        style={{ flex: 1, color: tokens.foreground, fontSize: 14, lineHeight: 18, fontWeight: "600", paddingRight: 4 }}
      >
        {item.title}
      </Text>
      {pinned ? <Icon name="check" size={14} color={tokens.mutedForeground} /> : null}
    </PressableScale>
  );
});

const QuickGrid = ({ items, loading }: { items: TopTileItem[]; loading: boolean }) => {
  const gutter = useGutter();
  const containerWidth = useContainerWidth();
  const columns = containerWidth >= 710 ? 4 : 2;
  const key = accountKey("oms-music.home.pinned");
  const [pins, setPins] = useState<string[]>(() => key ? kvGetJson<string[]>(key) ?? [] : []);
  const togglePin = (id: string) => {
    const next = pins.includes(id) ? pins.filter((v) => v !== id) : [id, ...pins].slice(0, 3);
    setPins(next);
    if (key) kvSetJson(key, next);
  };
  const ordered = ["liked", ...pins].flatMap((id) => items.filter((item) => item.key === id))
    .concat(items.filter((item) => item.key !== "liked" && !pins.includes(item.key)));
  const width = Math.floor((containerWidth - gutter * 2 - GRID_GAP * (columns - 1)) / columns);
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GRID_GAP, paddingHorizontal: gutter }}>
      {loading
        ? Array.from({ length: QUICK_GRID_ITEMS }, (_, i) => (
            <Skeleton key={i} width={width} height={GRID_ROW} borderRadius={6} />
          ))
        : ordered.slice(0, QUICK_GRID_ITEMS).map((item) => (
            <QuickTile key={item.key} item={item} width={width} pin={() => togglePin(item.key)} pinned={pins.includes(item.key)} />
          ))}
    </View>
  );
};

export default function HomeScreen() {
  const t = useT();
  const router = useRouter();
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);
  useTabScrollToTop(scrollRef);
  const reduce = useReducedMotion();
  const nativeHeader = Platform.OS !== "web" && !reduce;
  const bottomPadding = useContentBottomPadding();
  const cardWidth = useCardWidth();
  const artistWidth = useCardWidth(true);
  const [creating, setCreating] = useState(false);
  const user = useSessionStore((s) => s.user);
  const name = user?.name?.trim().split(/\s+/)[0];
  const [now, setNow] = useState(Date.now);
  useFocusEffect(useCallback(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []));
  const hour = new Date(now).getHours();
  const greeting = t(hour < 6 || hour >= 19 ? "native.home.goodEvening" : hour < 12 ? "native.home.goodMorning" : "native.home.goodAfternoon");
  const gutter = useGutter();

  const recentAlbumsQuery = useRecentAlbums(RECENT_ALBUMS_LIMIT);
  const mixesQuery = useMixes();
  const playlistsQuery = usePlaylists({ limit: 20 });
  const recommendationsQuery = useRandomAlbums(10);
  const topArtistsQuery = useTopArtists("30d", 10);

  // Puxar para refrescar (e o "Tentar de novo" do erro): as tabs mantêm o
  // Início montado, portanto um pedido que falhou no arranque nunca mais era
  // refeito por navegação nenhuma (dono, 2026-08-17).
  const [refreshing, setRefreshing] = useState(false);
  const refetchAll = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled([
        recentAlbumsQuery.refetch(),
        mixesQuery.refetch(),
        playlistsQuery.refetch(),
        recommendationsQuery.refetch(),
        topArtistsQuery.refetch(),
      ]);
    } finally {
      setRefreshing(false);
    }
    // Os objectos das queries são novos a cada render; os refetch, não.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    recentAlbumsQuery.refetch,
    mixesQuery.refetch,
    playlistsQuery.refetch,
    recommendationsQuery.refetch,
    topArtistsQuery.refetch,
  ]);

  const recentAlbums = useMemo(() => recentAlbumsQuery.data ?? [], [recentAlbumsQuery.data]);
  const playlists = useMemo(() => playlistsQuery.data ?? [], [playlistsQuery.data]);
  const recommendations = recommendationsQuery.data ?? [];
  const topArtists = topArtistsQuery.data ?? [];
  const hasSongs = recentAlbums.length + recommendations.length + topArtists.length > 0;
  const mixes = hasSongs ? [momentSummary, ...(mixesQuery.data ?? [])] : mixesQuery.data ?? [];

  // ----- grelha rápida: Gostadas + o que foi MESMO ouvido por último -------
  // Duas fontes: o registo LOCAL das colecções de onde se começou a tocar
  // (o servidor não sabe de contexto) e os ÁLBUNS recentes do servidor (que
  // cobrem os outros aparelhos). Sem repetidos, mais recente primeiro.
  const localRecents = useSyncExternalStore(
    subscribeRecentCollections,
    getRecentCollections,
    getRecentCollections,
  );
  // Quais destas escutas vieram de DENTRO de uma colecção (lib/albumPlayMarks).
  const albumPlayMarks = useSyncExternalStore(
    subscribeAlbumPlayMarks,
    getAlbumPlayMarks,
    getAlbumPlayMarks,
  );

  const recentTiles = useMemo(() => {
    const out: { at: number; item: TopTileItem }[] = [];
    const seen = new Set<string>();
    for (const entry of localRecents) {
      if (entry.kind === "liked" || entry.kind === "radio") continue;
      const id = `${entry.kind}:${entry.key}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const artwork: ArtworkSource = entry.heart
        ? { kind: "likedHeart" }
        : entry.artworkNodeId
          ? { kind: "node", nodeId: entry.artworkNodeId }
          : entry.artworkUrl
            ? { kind: "external", url: entry.artworkUrl }
            : { kind: "placeholder" };
      const onPress = (): void => {
        if (entry.kind === "playlist") {
          router.push(playlistRoute(Number(entry.key)));
        } else if (entry.kind === "album") {
          const split = entry.key.indexOf("::");
          router.push(albumRoute(entry.key.slice(0, split), entry.key.slice(split + 2)));
        } else if (entry.kind === "mix") {
          router.push(mixRoute(entry.key));
        }
      };
      out.push({ at: entry.at, item: { key: id, title: entry.title, artwork, onPress } });
    }
    for (const album of recentAlbums) {
      const segment = artistRouteSegment(album.artist) ?? "null";
      const id = `album:${segment}::${album.album ?? "null"}`;
      if (seen.has(id)) continue;
      // Tocar uma playlist não é escolher os álbuns das faixas dela: um álbum
      // cuja última escuta veio de dentro de uma colecção fica de fora.
      if (hiddenByCollectionPlay(albumPlayMarks[id], album.last_played_at)) continue;
      seen.add(id);
      out.push({
        at: Date.parse(album.last_played_at) || 0,
        item: {
          key: id,
          title: album.album || t("components.music.Home.unknownAlbum"),
          artwork: nodeArtwork(album.artwork_media_id),
          onPress: () => router.push(albumRoute(segment, album.album)),
        },
      });
    }
    out.sort((a, b) => b.at - a.at);
    return out.map((x) => x.item);
  }, [localRecents, albumPlayMarks, recentAlbums, router, t]);

  const quickItems = useMemo(() => {
    const items: TopTileItem[] = [
      {
        key: "liked",
        title: t("components.music.Sidebar.liked"),
        artwork: { kind: "likedHeart" },
        onPress: () => router.push("/liked"),
      },
      ...recentTiles,
    ];
    for (const playlist of playlists) {
      if (items.some((item) => item.key === `playlist:${playlist.id}`)) continue;
      items.push({
        key: `playlist:${playlist.id}`,
        title: playlist.name,
        artwork: playlistArtworkSource(playlist),
        onPress: () => router.push(playlistRoute(playlist.id)),
      });
    }
    return items;
  }, [recentTiles, playlists, router, t]);

  const choices = spotlightAlbums(recentAlbums, recommendations, now);
  const queries = [recentAlbumsQuery, mixesQuery, playlistsQuery, recommendationsQuery, topArtistsQuery];
  const allFailed = queries.every((q) => q.isError);
  const anyLoading = queries.some((q) => q.isLoading);
  const hasContent = recentTiles.length + recentAlbums.length + playlists.length + recommendations.length + topArtists.length > 0;
  const showError = allFailed && localRecents.length === 0;
  const showEmpty = !anyLoading && !allFailed && !hasContent;

  const doors: { key: string; icon: "radio" | "history" | "sparkles"; title: string; meta: string; route: Href }[] = [
    {
      key: "dj",
      icon: "radio",
      title: t("components.music.Dj.homeBanner"),
      meta: t("components.music.Dj.homeBannerSubtitle"),
      route: djRoute,
    },
    {
      key: "rewind",
      icon: "history",
      title: t("components.music.Rewind.homeBanner"),
      meta: t("components.music.Rewind.homeBannerSubtitle"),
      route: "/rewind",
    },
    {
      key: "assistant",
      icon: "sparkles",
      title: t("components.music.Assistant.homeBanner"),
      meta: t("components.music.Assistant.homeBannerSubtitle"),
      route: "/(main)/(tabs)/(assistant)/assistant",
    },
  ];

  const unknownAlbum = t("components.music.Home.unknownAlbum");
  const unknownArtist = t("components.music.Home.unknownArtist");

  return (
    <ScrollView
      ref={scrollRef}
      stickyHeaderIndices={nativeHeader ? [0] : undefined}
      stickyHeaderHiddenOnScroll={nativeHeader}
      style={{ flex: 1, backgroundColor: tokens.background, marginTop: insets.top }}
      contentContainerStyle={{ paddingBottom: bottomPadding + 24 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void refetchAll()}
          tintColor={tokens.mutedForeground}
        />
      }
    >
      {/* A ScrollView passa o estilo do cabeçalho fixo para o seu invólucro e
          substitui-o por flex: 1, por isso a linha vive numa View interior. */}
      <View style={{ backgroundColor: tokens.background }}>
        <View style={{ paddingTop: 8, paddingBottom: 4, paddingHorizontal: gutter, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Image source={require("../../../assets/images/icon.png")} style={{ width: 32, height: 32, borderRadius: 9 }} />
          <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1, fontSize: 24, fontWeight: "700", color: tokens.foreground, letterSpacing: -0.8 }}>
            {name ? greeting + ", " + name : greeting}
          </Text>
          <Pressable onPress={() => router.push("/listening-history" as Href)} accessibilityRole="button"
            accessibilityLabel={t("native.home.history")}
            style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <Icon name="history" size={21} color={tokens.foreground} />
          </Pressable>
          <HeaderAvatar />
        </View>
      </View>
      {!showError ? <SpotlightCard choices={choices} /> : null}

      {!showError && !showEmpty ? (
        <Section order={0}>
          <View style={{ paddingTop: 16 }}>
            <QuickGrid key={user?.id ?? "offline"}
              items={quickItems}
              loading={recentAlbumsQuery.isLoading && playlistsQuery.isLoading && localRecents.length === 0}
            />
          </View>
          <DiscoveryLinks />
        </Section>
      ) : null}

      {showError ? (
        <PageState loading={false} error onRetry={() => void refetchAll()} />
      ) : null}

      {/* Esqueleto enquanto carrega, colapso só quando a resposta CHEGOU vazia. */}
      {(recentAlbumsQuery.isLoading || recentAlbums.length > 0) ? (
        <Section order={1}>
          <ArtRail title={t("native.home.recentlyPlayed")} actionLabel={t("components.music.Home.showAll")} onAction={() => router.push("/listening-history" as Href)} loading={recentAlbumsQuery.isLoading}>
            {recentAlbums.map((album, i) => (
              <ArtCard
                key={`recent-${i}-${album.album ?? "null"}`}
                title={album.album || unknownAlbum}
                subtitle={artistDisplayName(album.artist) ?? unknownArtist}
                artwork={nodeArtwork(album.artwork_media_id)}
                width={cardWidth}
                onPress={() => router.push(albumRoute(artistRouteSegment(album.artist), album.album))}
              />
            ))}
          </ArtRail>
        </Section>
      ) : null}

      {!showError && !showEmpty ? (
        <Section order={2}>
          {mixesQuery.isLoading || mixes.length > 0 ? (
            <ArtRail title={t("components.music.Home.madeForYou")} loading={mixesQuery.isLoading}>
              {mixes.map((mix) => {
                const title = mixTitle(mix, t);
                return (
                  <ArtCard
                    key={mix.slug}
                    title={title}
                    width={cardWidth}
                    onPress={() => router.push(mixRoute(mix.slug))}
                    art={
                      <MixTileArtwork
                        kind={mix.kind}
                        stamp={mixStampText(mix, title)}
                        artworkUri={mix.artist ? artworkSourceUri(artistImageSource(mix.artist, "sm")) : null}
                        size={cardWidth}
                      />
                    }
                  />
                );
              })}
            </ArtRail>
          ) : (
            <SectionLabel title={t("components.music.Home.madeForYou")} />
          )}
          <View style={{ paddingTop: 8 }}>
            {doors.filter((d) => d.key !== "rewind" || recentAlbums.length > 0).map((door, i) => (
              <ListRow
                key={door.key}
                icon={door.icon}
                title={door.title}
                meta={door.meta}
                chevron
                last={i === doors.length - 1}
                onPress={() => router.push(door.route)}
              />
            ))}
          </View>
        </Section>
      ) : null}

      {(topArtistsQuery.isLoading || topArtists.length > 0) ? (
        <Section order={3}>
          <ArtRail
            title={t("components.music.Home.yourArtists")}
            actionLabel={t("components.music.Home.showAll")}
            onAction={() => router.push("/artists")}
            loading={topArtistsQuery.isLoading}
            circle
          >
            {topArtists.map((row, i) => {
              const name = artistDisplayName(row.artist) ?? unknownArtist;
              const segment = artistRouteSegment(row.artist) ?? "null";
              return (
                <ArtCard
                  key={`artist-${i}-${name}`}
                  title={name}
                  circle
                  width={artistWidth}
                  artwork={typeof row.artist === "object" ? artistImageSource(row.artist, "sm") : { kind: "initials", name }}
                  onPress={() => router.push(artistRoute(segment))}
                />
              );
            })}
          </ArtRail>
        </Section>
      ) : null}

      {/* Rádios dos artistas que ouves: só no "Tudo" (uma rádio não é artista
          nem álbum, um filtro que a mostrasse mentia). */}
      {topArtists.length > 0 ? (
        <Section order={4}>
          <ArtRail title={t("components.music.Home.radiosForYou")}>
            {topArtists.slice(0, 8).map((row, i) => {
              const name = artistDisplayName(row.artist) ?? unknownArtist;
              const segment = artistRouteSegment(row.artist) ?? "null";
              const uri = typeof row.artist === "object" ? artworkSourceUri(artistImageSource(row.artist, "sm")) : null;
              return (
                <ArtCard
                  key={`radio-${i}-${name}`}
                  title={name}
                  subtitle={t("components.music.Hero.radio")}
                  width={cardWidth}
                  onPress={() => router.push(artistRadioRoute(segment))}
                  art={<MixTileArtwork kind="top_artist" stamp={name} artworkUri={uri} size={cardWidth} icon="radio" />}
                />
              );
            })}
          </ArtRail>
        </Section>
      ) : null}

      {(recommendationsQuery.isLoading || recommendations.length > 0) ? (
        <Section order={5}>
          <ArtRail title={t("components.music.Home.recommendationsToday")} loading={recommendationsQuery.isLoading}>
            {recommendations.map((album, i) => (
              <ArtCard
                key={`album-${i}-${album.name ?? "null"}`}
                title={album.name || unknownAlbum}
                subtitle={artistDisplayName(album.artist) ?? unknownArtist}
                artwork={nodeArtwork(album.artwork_media_id)}
                width={cardWidth}
                onPress={() =>
                  router.push(albumRoute(album.artist_slug ?? artistRouteSegment(album.artist), album.name))
                }
              />
            ))}
          </ArtRail>
        </Section>
      ) : null}

      {(playlistsQuery.isLoading || playlists.length > 0) ? (
        <Section order={6}>
          <ArtRail
            title={t("components.music.Home.yourPlaylists")}
            actionLabel={t("components.music.Home.showAll")}
            onAction={() => router.push("/playlists")}
            loading={playlistsQuery.isLoading}
          >
            {playlists.map((playlist) => (
              <ArtCard
                key={playlist.id}
                title={playlist.name}
                subtitle={t("components.music.Home.playlistSubtitle")}
                artwork={playlistArtworkSource(playlist)}
                width={cardWidth}
                onPress={() => router.push(playlistRoute(playlist.id))}
              />
            ))}
          </ArtRail>
        </Section>
      ) : null}

      {showEmpty ? (
        <PageState
          loading={false}
          empty
          emptyIcon="music"
          emptyText={t("native.home.emptyAll")}
          emptyActionLabel={t("native.home.files")}
          onEmptyAction={() => router.push("/settings/import")}
        />
      ) : null}

      {showEmpty ? <ListRow icon="plus" title={t("native.home.create")} onPress={() => setCreating(true)} last /> : null}
      {creating ? <CreatePlaylistDialog visible onClose={() => setCreating(false)} onCreated={(p) => router.push(playlistRoute(p.id))} /> : null}
      <Section order={7}>
          <View style={{ paddingTop: 28 }}>
            <FriendsStrip />
          </View>
      </Section>
    </ScrollView>
  );
}
