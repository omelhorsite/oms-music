import React, { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { legacyReorder, movePlaylistSong, playlistOrder } from "@/api/queries/playlistOrder";
import { keys } from "@/api/queryKeys";
import type { PlaylistSong } from "@/domain/playlist";
import { PLAYLIST_SONGS_PAGE_SIZE } from "@/domain/playlistPages";
import { useContentBottomPadding } from "@/features/shell/metrics";
import { useLocale, useT } from "@/i18n";
import { accountKey } from "@/lib/accountScope";
import { useTheme } from "@/theme/provider";
import { playlistMoves, reorderPages, type MoveNotice } from "./playlistMoves";

const copy = {
  pt: {
    moved: "Ordem atualizada", undone: "Movimento desfeito",
    changed: "A playlist mudou. A atualizar a ordem…",
    unavailable: "Carrega a playlist inteira para mudar a ordem.",
    failed: "Não foi possível guardar a ordem.",
  },
  en: {
    moved: "Order updated", undone: "Move undone",
    changed: "The playlist changed. Reloading the order.",
    unavailable: "Load the full playlist to reorder it.",
    failed: "Couldn’t save the new order.",
  },
  lv: {
    moved: "Secība atjaunināta", undone: "Pārvietošana atsaukta",
    changed: "Atskaņošanas saraksts ir mainījies. Secība tiek ielādēta no jauna.",
    unavailable: "Lai mainītu secību, ielādē visu atskaņošanas sarakstu.",
    failed: "Neizdevās saglabāt jauno secību.",
  },
};

type Pages = InfiniteData<PlaylistSong[]>;

export function usePlaylistMoves(id: number) {
  const qc = useQueryClient();
  const [notice, notify] = useState<MoveNotice | null>(null);
  const account = accountKey("playlist");
  const writer = useMemo(() => {
    const key = keys.playlistSongs(id);
    return playlistMoves({
      current: () => !!account && account === accountKey("playlist"),
      read() {
        const data = qc.getQueryData<Pages>(key);
        if (!data?.pages.length || data.pages.some((page, i) =>
          data.pageParams[i] !== i + 1 || (i < data.pages.length - 1 && page.length !== PLAYLIST_SONGS_PAGE_SIZE)
        )) return null;
        const rows = data.pages.flat();
        if (rows.some(row => row.id <= 0 || row.playlist_id !== id)) return null;
        return { ids: rows.map(row => row.song_id), full: data.pages.at(-1)!.length < PLAYLIST_SONGS_PAGE_SIZE };
      },
      write(ids) {
        void qc.cancelQueries({ queryKey: key, exact: true });
        qc.setQueryData<Pages>(key, data => data && { ...data, pages: reorderPages(data.pages, ids) });
      },
      order: () => playlistOrder(id),
      move: body => movePlaylistSong(id, body),
      legacy: ids => legacyReorder(id, ids),
      refresh: () => void qc.invalidateQueries({ queryKey: key, exact: true }),
      notify,
    });
  }, [account, id, qc]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(null), 7000);
    return () => clearTimeout(timer);
  }, [notice]);

  return { writer, notice };
}

export function MoveFeedback({ notice, onUndo }: { notice: MoveNotice; onUndo?: () => void }) {
  const locale = useLocale();
  const t = useT();
  const { tokens } = useTheme();
  const bottom = useContentBottomPadding();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        position: "absolute", bottom, left: 16, right: 16, gap: 12, paddingHorizontal: 16,
        minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: tokens.border,
        flexDirection: "row", alignItems: "center", backgroundColor: tokens.card,
      }}
    >
      <Text style={{ flex: 1, color: tokens.foreground, paddingVertical: 10 }}>{copy[locale][notice]}</Text>
      {onUndo && (
        <Pressable accessibilityRole="button" onPress={onUndo} hitSlop={6} style={{ minHeight: 44, justifyContent: "center" }}>
          <Text style={{ fontWeight: "700", color: tokens.foreground }}>{t("native.player.queueUndo")}</Text>
        </Pressable>
      )}
    </View>
  );
}
