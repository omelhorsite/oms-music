/**
 * O painel de uma música: cabeçalho (capa, título, estado) e três abas,
 * Letra (o editor), Processamento (cada passo, ao vivo) e Detalhes
 * (metadados). Ao lado da lista no computador, por cima dela no telefone.
 */
import React, { useMemo } from "react";
import { ScrollView, Text, View } from "react-native";
import { songArtworkSource } from "@/domain/artwork";
import { formatArtists, formatDuration } from "@/domain/format";
import type { Song } from "@/domain/song";
import { useTheme } from "@/theme/provider";
import { ArtworkImage } from "@/ui";
import { Details } from "./Details";
import { LyricsEditor } from "./LyricsEditor";
import { isRunning, type SongRowModel } from "./model";
import { analysisChip, lyricsChip, Pipeline, stemsChip, useTm } from "./Pipeline";
import { Btn, StatusChip, Tabs, type ToastState } from "./ui";

export type InspectorTab = "lyrics" | "process" | "details";

export const Inspector = ({
  row,
  allRows,
  tab,
  onTab,
  wide,
  onClose,
  onOpen,
  notify,
}: {
  row: SongRowModel;
  allRows: readonly SongRowModel[];
  tab: InspectorTab;
  onTab: (tab: InspectorTab) => void;
  wide: boolean;
  onClose?: () => void;
  onOpen: (song: Song) => void;
  notify: (toast: Omit<ToastState, "id">) => void;
}) => {
  const tm = useTm();
  const { tokens } = useTheme();
  const song = row.song;
  const art = useMemo(() => songArtworkSource(song), [song]);
  const running = row.ops.filter(isRunning).length;
  const pad = wide ? 20 : 16;

  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: tokens.background }}>
      <View style={{ paddingHorizontal: pad, paddingTop: wide ? 18 : 12, gap: 12 }}>
        <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
          <ArtworkImage source={art} songId={song.id} size={wide ? 64 : 52} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text numberOfLines={2} style={{ color: tokens.foreground, fontSize: wide ? 18 : 17, fontWeight: "700" }}>
              {song.title}
            </Text>
            <Text numberOfLines={1} style={{ color: tokens.mutedForeground, fontSize: 13 }}>
              {[formatArtists(song) || "-", song.album, formatDuration(song.duration)].filter(Boolean).join(" · ")}
            </Text>
          </View>
          {onClose ? <Btn icon="x" onPress={onClose} label={wide ? undefined : tm("close")} small /> : null}
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <StatusChip {...lyricsChip(row, tm)} />
          <StatusChip {...stemsChip(row, tm)} />
          <StatusChip {...analysisChip(row, tm)} />
          {row.issues.length > 0 ? <StatusChip tone="warn" label={tm(`issue.${row.issues[0]}`)} /> : null}
          {row.duplicates > 1 ? <StatusChip tone="warn" label={tm("filters.duplicates")} /> : null}
        </View>
        <Tabs<InspectorTab>
          value={tab}
          onChange={onTab}
          tabs={[
            { id: "lyrics", label: tm("tab.lyrics") },
            { id: "process", label: tm("tab.process"), badge: running > 0 ? `● ${running}` : null },
            { id: "details", label: tm("tab.details"), badge: row.issues.length > 0 ? String(row.issues.length) : null },
          ]}
        />
      </View>
      {tab === "lyrics" ? (
        <View style={{ flex: 1, minHeight: 0, paddingHorizontal: pad, paddingBottom: wide ? 12 : 8 }}>
          <LyricsEditor key={song.id} song={song} active wide={wide} notify={notify} />
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: pad, paddingBottom: 48 }}>
          {tab === "process" ? (
            <Pipeline row={row} song={song} notify={notify} />
          ) : (
            <Details key={`${song.id}:${song.updated_at}`} row={row} allRows={allRows} onOpen={onOpen} notify={notify} />
          )}
        </ScrollView>
      )}
    </View>
  );
};
