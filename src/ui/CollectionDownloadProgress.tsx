/** Only this leaf listens for download transitions. The compact artist
 * action bar gets a counter. Playlists also have room for state and retry. */
import React from "react";
import { Pressable, Text, View } from "react-native";
import type { Song } from "@/domain/song";
import { useT } from "@/i18n";
import { useTheme } from "@/theme/provider";
import { summarizeDownloads, useDownloadStatusVersion } from "./downloadStatus";

interface Props {
  songs: readonly Song[];
  waitingForWifi?: boolean;
  onRetry?: () => void;
  expectedCount?: number;
}

export const CollectionDownloadProgress = ({ songs, waitingForWifi, onRetry, expectedCount }: Props) => {
  const { tokens, ink } = useTheme();
  const t = useT();
  useDownloadStatusVersion();
  const ids = songs.filter((song) => !song.jam_song).map((song) => song.id);
  const summary = summarizeDownloads(ids);
  const total = Math.max(summary.total, expectedCount ?? 0);
  const complete = summary.done === total;
  if (total === 0 || (complete && !onRetry)) return null;
  const failed = summary.pending === 0 && summary.error > 0;
  const message = complete
    ? t("components.music.ActionBar.offlineReady")
    : waitingForWifi
      ? t("components.music.ActionBar.offlineWifi")
      : failed
        ? t("components.music.ActionBar.offlineFailed", { count: summary.error })
        : t("components.music.ActionBar.offlineProgress", { done: summary.done, total });
  const label = (
    <Text
      accessibilityLiveRegion="polite"
      style={{
        color: failed ? ink.destructive : tokens.mutedForeground,
        fontSize: 13,
        fontVariant: ["tabular-nums"],
        marginLeft: onRetry ? 0 : -4,
      }}
      numberOfLines={1}
    >
      {message}
    </Text>
  );
  if (!onRetry) return label;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: 20, marginBottom: 10 }}>
      {label}
      {!complete && !waitingForWifi && !summary.pending && summary.total === total ? (
        <Pressable hitSlop={10} accessibilityRole="button" onPress={onRetry}>
          <Text style={{ color: tokens.foreground, fontWeight: "600", fontSize: 13 }}>{t("native.common.retry")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};
