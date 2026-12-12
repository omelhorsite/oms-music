import React from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRecentAlbums } from "@/api/queries/playEvents";
import { artistDisplayName, artistRouteSegment } from "@/domain/album";
import { useContentBottomPadding } from "@/features/shell/metrics";
import { useT } from "@/i18n";
import { albumRoute } from "@/lib/routes";
import { useTheme } from "@/theme/provider";
import { ArtworkImage } from "@/ui";
import { PageState, useGutter } from "@/ui/page";

export default function History() {
  const t = useT();
  const router = useRouter();
  const gutter = useGutter();
  const { tokens } = useTheme();
  const top = useSafeAreaInsets().top;
  const bottom = useContentBottomPadding();
  const recent = useRecentAlbums(48);
  return (
    <View style={{ flex: 1, paddingTop: top + 8 }}>
      <Text accessibilityRole="header" style={{ color: tokens.foreground, marginLeft: 60, fontWeight: "700", fontSize: 24, lineHeight: 44 }}>
        {t("native.home.history")}
      </Text>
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
    </View>
  );
}
