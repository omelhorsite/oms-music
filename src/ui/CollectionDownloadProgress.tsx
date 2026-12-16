/** Only this leaf listens for download transitions. The compact artist
 * action bar gets a counter. Playlists also have room for state and retry. */
import React, { useMemo } from "react";
import { Image } from "expo-image";
import { GhostIconButton } from "./buttons";
import { progressRingUri } from "./iconSvg";
import { Pressable, Text, View } from "react-native";
import type { Song } from "@/domain/song";
import { useT } from "@/i18n";
import { useTheme } from "@/theme/provider";
import {
  collectionDownloadFraction,
  collectionDownloadSnapshot,
  summarizeDownloads,
  useDownloadBadgeVersion,
  useDownloadStatusVersion,
} from "./downloadStatus";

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

/** Keep the progress subscription in the 44 pt button. The action bar
 * and the track list should never render for a byte-count update. */
export const CollectionDownloadButton = ({
  songs, expectedCount, preparing, onPress,
}: Pick<Props, "songs" | "expectedCount"> & { preparing: boolean; onPress: () => void }) => {
  const t = useT();
  const ids = useMemo(() => songs.filter((s) => !s.jam_song).map((s) => s.id), [songs]);
  useDownloadStatusVersion();
  const snapshot = collectionDownloadSnapshot(ids, expectedCount);
  if (!preparing && !snapshot.active.length) {
    return (
      <GhostIconButton icon={snapshot.done === snapshot.total ? "cloud-check" : "clock"} size={22} active onPress={onPress}
        accessibilityLabel={snapshot.errors
          ? t("components.music.ActionBar.offlineFailed", { count: snapshot.errors }) + ". " + t("components.music.ActionBar.offlineOn")
          : t("components.music.ActionBar.offlineOn")} />
    );
  }
  return <TransferButton snapshot={snapshot} preparing={preparing} onPress={onPress} />;
};

const TransferButton = ({ snapshot, preparing, onPress }: {
  snapshot: ReturnType<typeof collectionDownloadSnapshot>;
  preparing: boolean;
  onPress: () => void;
}) => {
  const t = useT();
  const { tokens } = useTheme();
  useDownloadBadgeVersion();
  const progress = preparing ? 0 : collectionDownloadFraction(snapshot);
  const status = preparing
    ? t("components.music.ActionBar.offlinePreparing")
    : `${Math.floor(progress * 100)}%`;
  return (
    <View style={{ width: 44, height: 44 }}>
      <Image
        accessible={false}
        alt=""
        source={{ uri: progressRingUri(Math.min(progress, 0.95), tokens.foreground) }}
        style={{ position: "absolute", left: 7, top: 7, width: 30, height: 30 }}
      />
      <GhostIconButton icon={preparing ? "x" : "download"} size={13} onPress={onPress}
        accessibilityLabel={preparing
          ? `${t("native.common.cancel")} · ${status}`
          : `${t("components.music.ActionBar.offlineOn")} · ${status}`} />
    </View>
  );
};
