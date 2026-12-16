import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { useIsFocused, useRouter } from "expo-router";
import { useAlbumSongs } from "@/api/queries/songs";
import { useSessionStore } from "@/auth/session";
import { getTransport } from "@/contracts/transport";
import { primaryArtistSegment } from "@/domain/format";
import { beginCollectionPlay } from "@/features/playlist/completePlaylist";
import { useT } from "@/i18n";
import { recordRecentCollection } from "@/lib/recentCollections";
import { albumRoute } from "@/lib/routes";
import { getPlaybackView, usePlaybackView } from "@/remote/mirror";
import { BRAND_LOGO } from "@/theme/tokens";
import { ArtworkImage, Icon, useContainerWidth } from "@/ui";
import { PlaybackGlyph } from "@/ui/PlaybackGlyph";
import { PressableScale, Reveal, useTween } from "@/ui/motion";
import { useGutter } from "@/ui/page";
import { gradientBackground, linearGradient } from "@/ui/uiTheme";
import type { SpotlightAlbum } from "./spotlight";

export function SpotlightCard({ choices }: { choices: SpotlightAlbum[] }) {
  const [index, setIndex] = useState(0);
  const album = choices[index % choices.length];
  if (!album) return null;
  return <Spotlight key={JSON.stringify([album.segment, album.name])} album={album}
    change={choices.length > 1 ? () => setIndex((i) => i + 1) : undefined} />;
}

function Spotlight({ album, change }: { album: SpotlightAlbum; change?: () => void }) {
  const t = useT();
  const router = useRouter();
  const gutter = useGutter();
  const wide = useContainerWidth() > 610;
  const [busy, setBusy] = useState(false);
  // The card is keyed by album. The frame and controls stay still while
  // the new cover settles behind the title, even on a quick second tap.
  const entrance = useTween(1, { from: 0, duration: 620 });
  const tracks = useAlbumSongs(album.name, false);
  const focused = useIsFocused();
  const active = useRef(false);
  useEffect(() => {
    active.current = focused;
    return () => { active.current = false; };
  }, [focused]);
  const key = album.segment + "::" + album.name;
  const same = usePlaybackView((v) => v.queueContext?.kind === "album" && v.queueContext.key === key);
  const playing = usePlaybackView((v) => v.playing);
  const open = () => router.push(albumRoute(album.segment, album.name));
  const play = async () => {
    if (busy) return;
    const currentIntent = beginCollectionPlay();
    if (same) return getTransport().toggle();
    const session = useSessionStore.getState().session;
    const queue = getPlaybackView().queue;
    setBusy(true);
    try {
      const songs = tracks.data ?? (await tracks.refetch()).data;
      if (!currentIntent() || !active.current || session !== useSessionStore.getState().session || queue !== getPlaybackView().queue) return;
      const selection = songs?.filter((s) => primaryArtistSegment(s) === album.segment);
      if (!selection?.length) return open();
      getTransport().setQueue(selection, 0, { context: { kind: "album", key } });
      recordRecentCollection({ kind: "album", key, title: album.name, artworkNodeId: album.mediaId });
    } finally {
      setBusy(false);
    }
  };
  const action = same && playing ? t("components.music.BottomBar.pause") : t("native.home.listen");
  return (
    <View style={{ marginHorizontal: gutter, marginTop: 16, overflow: "hidden", borderRadius: 18, backgroundColor: "#201825" }}>
      <Animated.View pointerEvents="none" style={{
        position: "absolute", right: 0, top: 0, bottom: 0, width: wide ? "67%" : "72%",
        opacity: entrance.interpolate({ inputRange: [0, 0.65], outputRange: [0.2, 1], extrapolate: "clamp" }),
        transform: [
          { translateX: entrance.interpolate({ inputRange: [0, 1], outputRange: [wide ? 34 : 18, 0] }) },
          { scale: entrance.interpolate({ inputRange: [0, 1], outputRange: [1.12, 1] }) },
        ],
      }}>
        <ArtworkImage nodeId={album.mediaId} shape="square" style={{ width: "100%", height: "100%" }} />
      </Animated.View>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, gradientBackground(linearGradient("90deg",
        "#201825 0%", "#201825 30%", "rgba(32,24,37,0.82) 48%", "rgba(32,24,37,0) 84%"))]} />
      <View style={{ padding: wide ? 26 : 18, gap: 16 }}>
        <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={album.name + ", " + album.artist}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 14 }}>
            <Icon name="sparkles" size={15} color={BRAND_LOGO} />
            <Text numberOfLines={1} style={{ maxWidth: "82%", fontSize: 12, color: "#f0eaf4", fontWeight: "500" }}>
              {album.days == null ? t("native.home.fromLibrary") : t("native.home.rediscover", { count: album.days })}
            </Text>
          </View>
          <Reveal duration={410} distance={14}>
            <Text numberOfLines={2} style={{ width: "64%", color: "#ffffff", fontWeight: "800", fontSize: wide ? 44 : 30, letterSpacing: -1.3 }}>
              {album.name}
            </Text>
          </Reveal>
          <Reveal order={2} duration={360} distance={8}>
            <Text numberOfLines={1} style={{ marginTop: 3, width: "64%", color: "#e5dfea", fontSize: 14 }}>{album.artist}</Text>
          </Reveal>
        </Pressable>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <PressableScale accessibilityRole="button" accessibilityLabel={action} disabled={busy}
            onPress={() => void play()} style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: 17, backgroundColor: BRAND_LOGO, borderRadius: 24 }}>
            {busy ? <ActivityIndicator size="small" color="#201825" /> : <PlaybackGlyph playing={same && playing} color="#201825" size={17} />}
            <Text style={{ color: "#201825", fontWeight: "700" }}>{action}</Text>
          </PressableScale>
          {change ? <PressableScale accessibilityRole="button" accessibilityLabel={t("native.home.swap")} onPress={change}
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "#ffffff20", alignItems: "center", justifyContent: "center" }}>
            <Animated.View style={{ transform: [{ rotate: entrance.interpolate({
              inputRange: [0, 1], outputRange: ["-180deg", "0deg"],
            }) }] }}>
              <Icon name="refresh-cw" color="#fff" size={18} />
            </Animated.View>
          </PressableScale> : null}
        </View>
      </View>
    </View>
  );
}
