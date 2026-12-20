/**
 * Gestão das músicas (Definições > Músicas). Uma lista densa de toda a
 * biblioteca com o estado de tudo o que se deriva de cada música (letra,
 * tempos, voz separada, análise), filtros pelos problemas (sem letra, sem
 * tempos, separação falhada, duplicados, metadados em falta, ...), selecção
 * para pedir passos em massa e, ao lado (computador) ou por cima (telefone),
 * o painel da música: editor da letra contra o leitor, processamento ao vivo
 * e detalhes. Tudo o que é do Music funciona em todas as plataformas; o que
 * passa pela importação vem de ./manage/importActions(.web).tsx e só existe
 * na web.
 *
 * A lista continua a ser /songs infinito (500 por página, as seguintes
 * carregam sozinhas); o estado vem de GET /songs/manage numa pergunta, e as
 * operações em curso de 2 em 2 s enquanto houver alguma.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useDeleteSong, useSongsInfinite } from "@/api/queries/songs";
import { songArtworkSource } from "@/domain/artwork";
import { formatArtists, formatDuration } from "@/domain/format";
import type { SongId } from "@/domain/ids";
import type { Song } from "@/domain/song";
import { useContentBottomPadding, useContentTopPadding } from "@/features/shell/metrics";
import { useT } from "@/i18n";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/theme/provider";
import { RADIUS } from "@/theme/tokens";
import { ArtworkImage, ConfirmDialog, Icon, useContainerWidth, useDesktopShell } from "@/ui";
import { ListSkeleton, PageState, PageTitle, useGutter } from "@/ui/page";
import { useApiErrorMessage } from "./ui";
import { MetadataModifierDialog } from "./metadataModifier";
import { NAV_WIDTH } from "./split";
import { isActive, useManageIndex, useOperations, type SongStatus, type Stage } from "./manage/api";
import { useReprocess } from "./manage/actions";
import { IMPORT_ACTIONS_AVAILABLE, SearchLyricsAgain } from "./manage/importActions";
import { Inspector, type InspectorTab } from "./manage/Inspector";
import {
  buildRows,
  isRunning,
  matchesProblem,
  PROBLEM_FILTERS,
  problemCounts,
  sortRows,
  textMatches,
  timingStage,
  type ProblemFilter,
  type SongRowModel,
  type SortKey,
} from "./manage/model";
import { analysisChip, lyricsChip, stemsChip, useTm } from "./manage/Pipeline";
import { Btn, StatusChip, Toast, useToneColor, type ToastState } from "./manage/ui";

const TABLE_KEY = "components.music.Settings.SongsTable";
const DELETE_KEY = `${TABLE_KEY}.DeleteSongDialog`;
const AUTO_PAGES = 12;
const WIDE = 980;
const SORTS: SortKey[] = ["added", "title", "artist", "album", "duration", "lyrics", "updated"];

const isTyping = (): boolean => {
  if (typeof document === "undefined") return false;
  const el = document.activeElement as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
};

interface Cols {
  album: boolean;
  albumWidth: number;
  chips: boolean;
}

const Row = React.memo(
  ({
    row,
    wide,
    cols,
    selected,
    checked,
    selecting,
    gutter,
    onPress,
    onLongPress,
    onCheck,
  }: {
    row: SongRowModel;
    wide: boolean;
    cols: Cols;
    selected: boolean;
    checked: boolean;
    selecting: boolean;
    gutter: number;
    onPress: (row: SongRowModel) => void;
    onLongPress: (row: SongRowModel) => void;
    onCheck: (row: SongRowModel) => void;
  }) => {
    const { tokens } = useTheme();
    const tm = useTm();
    const tone = useToneColor();
    const song = row.song;
    const art = useMemo(() => songArtworkSource(song), [song]);
    const running = row.ops.find(isRunning);
    const failed = !running && row.ops.some((op) => op.status === "failed");
    const lyr = lyricsChip(row, tm);
    const stm = stemsChip(row, tm);
    const ana = analysisChip(row, tm);
    return (
      <Pressable
        onPress={() => onPress(row)}
        onLongPress={() => onLongPress(row)}
        delayLongPress={280}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={song.title}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
          height: wide ? 52 : 68,
          flexDirection: "row",
          alignItems: "center",
          gap: wide ? 12 : 12,
          paddingHorizontal: wide ? 12 : gutter,
          backgroundColor: selected ? tokens.secondary : pressed || hovered ? tokens.accent : "transparent",
          borderLeftWidth: wide ? 2 : 0,
          borderLeftColor: selected ? tokens.foreground : "transparent",
        })}
      >
        {selecting || wide ? (
          <Pressable onPress={() => onCheck(row)} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked }}>
            <View
              style={{
                width: 18,
                height: 18,
                borderRadius: 5,
                borderWidth: 1.5,
                borderColor: checked ? tokens.foreground : tokens.border,
                backgroundColor: checked ? tokens.foreground : "transparent",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {checked ? <Icon name="check" size={12} color={tokens.background} /> : null}
            </View>
          </Pressable>
        ) : null}
        <ArtworkImage source={art} songId={song.id} size={wide ? 36 : 44} />
        <View style={{ flex: 1, minWidth: 0, gap: wide ? 1 : 3 }}>
          <Text numberOfLines={1} style={{ color: tokens.foreground, fontSize: wide ? 14 : 15, fontWeight: "600" }}>
            {song.title}
          </Text>
          <Text numberOfLines={1} style={{ color: tokens.mutedForeground, fontSize: wide ? 12 : 13 }}>
            {[formatArtists(song) || "-", wide ? null : song.album].filter(Boolean).join(" · ")}
          </Text>
          {!wide ? (
            <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
              {[lyr, stm, ana].map((c, i) => (
                <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: tone(c.tone === "run" ? "ok" : c.tone) }} />
                  <Text numberOfLines={1} style={{ color: tokens.mutedForeground, fontSize: 11 }}>{c.label}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
        {wide && cols.album ? (
          <Text numberOfLines={1} style={{ width: cols.albumWidth, color: tokens.mutedForeground, fontSize: 12 }}>
            {song.album ?? ""}
          </Text>
        ) : null}
        {wide && cols.chips ? (
          <>
            <View style={{ width: 132 }}>
              <StatusChip compact {...lyr} />
            </View>
            <View style={{ width: 112 }}>
              <StatusChip compact {...stm} />
            </View>
            <View style={{ width: 106 }}>
              <StatusChip compact {...ana} />
            </View>
          </>
        ) : wide ? (
          <View style={{ width: 84, flexDirection: "row", gap: 10, alignItems: "center" }}>
            {([["list-music", lyr], ["mic-vocal", stm], ["audio-waveform", ana]] as const).map(([icon, c]) => (
              <View
                key={icon}
                accessibilityLabel={c.label}
                // @ts-expect-error title is a react-native-web prop (tooltip on hover)
                title={c.label}
              >
                <Icon name={icon} size={16} color={c.tone === "muted" ? tokens.border : tone(c.tone === "run" ? "ok" : c.tone)} />
              </View>
            ))}
          </View>
        ) : null}
        <View style={{ width: 18, alignItems: "center" }}>
          {running ? (
            <StatusChip compact tone="run" label="" title={tm(`step.${running.step ?? "queued"}`)} />
          ) : failed ? (
            <Icon name="alert-circle" size={14} color={tone("bad")} />
          ) : row.issues.length > 0 || row.duplicates > 1 ? (
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: tone("warn") }} />
          ) : null}
        </View>
        <Text style={{ width: 40, textAlign: "right", color: tokens.mutedForeground, fontSize: 12, fontVariant: ["tabular-nums"] }}>
          {formatDuration(song.duration)}
        </Text>
      </Pressable>
    );
  },
);
Row.displayName = "ManageRow";

const Pill = ({ label, count, active, onPress }: { label: string; count: number; active: boolean; onPress: () => void }) => {
  const { tokens } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={({ hovered }: { pressed: boolean; hovered?: boolean }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 30,
        paddingHorizontal: 12,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: active ? tokens.primary : tokens.border,
        backgroundColor: active ? tokens.primary : hovered ? tokens.accent : "transparent",
        opacity: count === 0 && !active ? 0.5 : 1,
      })}
    >
      <Text style={{ color: active ? tokens.primaryForeground : tokens.foreground, fontSize: 12, fontWeight: "600" }}>{label}</Text>
      <Text style={{ color: active ? tokens.primaryForeground : tokens.mutedForeground, fontSize: 12, fontVariant: ["tabular-nums"] }}>{count}</Text>
    </Pressable>
  );
};

export default function SongsManagementScreen() {
  const t = useT();
  const tm = useTm();
  const { tokens } = useTheme();
  const gutter = useGutter();
  const topPadding = useContentTopPadding();
  const bottomPadding = useContentBottomPadding();
  const errorMessage = useApiErrorMessage();

  const songsQuery = useSongsInfinite();
  const index = useManageIndex();
  const deleteSong = useDeleteSong();

  // A largura do painel das Definições: no computador, a área principal
  // menos a coluna das secções; no telefone, a janela.
  const containerWidth = useContainerWidth();
  const desktop = useDesktopShell();
  const width = Math.max(0, containerWidth - (desktop ? NAV_WIDTH : 0));
  const wide = width >= WIDE;
  const panelWidth = Math.round(Math.min(600, Math.max(420, width * 0.4)));
  const listWidth = wide ? width - panelWidth : width;
  const cols = useMemo<Cols>(
    () => ({ album: listWidth >= 760, albumWidth: Math.round(listWidth * 0.18), chips: listWidth >= 1040 }),
    [listWidth],
  );
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ProblemFilter>("all");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "added", desc: true });
  const [checked, setChecked] = useState<Set<number>>(() => new Set());
  const [selecting, setSelecting] = useState(false);
  const [pickedId, setOpenId] = useState<number | null>(null);
  const [tab, setTab] = useState<InspectorTab>("lyrics");
  const [toast, setToast] = useState<ToastState | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [toolOpen, setToolOpen] = useState(false);
  const toastSeq = useRef(0);
  const list = useRef<FlatList<SongRowModel>>(null);
  const search = useRef<TextInput>(null);

  const notify = useCallback((next: Omit<ToastState, "id">) => setToast({ ...next, id: ++toastSeq.current }), []);
  const clearToast = useCallback(() => setToast(null), []);
  const { run, busy } = useReprocess(notify);

  const seedOps = index.data?.operations;
  const opsQuery = useOperations(seedOps);
  const ops = useMemo(() => opsQuery.data?.operations ?? seedOps ?? [], [opsQuery.data, seedOps]);

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = songsQuery;
  const pageCount = songsQuery.data?.pages.length ?? 0;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && pageCount < AUTO_PAGES) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, pageCount, fetchNextPage]);

  const songs = useMemo(() => songsQuery.data?.pages.flat() ?? [], [songsQuery.data]);
  const statuses = useMemo(() => {
    const map = new Map<number, SongStatus>();
    for (const s of index.data?.songs ?? []) map.set(s.id, s);
    return map;
  }, [index.data]);
  const rows = useMemo(() => buildRows(songs, statuses, ops), [songs, statuses, ops]);
  const textRows = useMemo(() => rows.filter((r) => textMatches(r.song, query)), [rows, query]);
  const counts = useMemo(() => problemCounts(textRows), [textRows]);
  const visible = useMemo(
    () => sortRows(textRows.filter((r) => matchesProblem(r, filter)), sort.key, sort.desc),
    [textRows, filter, sort],
  );
  // No computador o painel mostra sempre uma música: a primeira da lista.
  const openId = pickedId ?? (wide ? (visible[0]?.song.id ?? null) : null);
  const openRow = useMemo(() => rows.find((r) => r.song.id === openId) ?? null, [rows, openId]);
  const checkedRows = useMemo(() => rows.filter((r) => checked.has(r.song.id)), [rows, checked]);

  const open = useCallback((song: Song | SongRowModel) => {
    const id = "song" in song ? song.song.id : song.id;
    setOpenId(id);
  }, []);

  const toggle = useCallback((id: SongId) => {
    haptics.select();
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setChecked(new Set());
    setSelecting(false);
  }, []);

  const onPress = useCallback(
    (row: SongRowModel) => {
      if (selecting && !wide) toggle(row.song.id);
      else open(row);
    },
    [selecting, wide, toggle, open],
  );
  const onLongPress = useCallback(
    (row: SongRowModel) => {
      haptics.press();
      setSelecting(true);
      toggle(row.song.id);
    },
    [toggle],
  );
  const onCheck = useCallback(
    (row: SongRowModel) => {
      setSelecting(true);
      toggle(row.song.id);
    },
    [toggle],
  );

  const moveCursor = useCallback(
    (delta: number) => {
      if (visible.length === 0) return;
      const at = visible.findIndex((r) => r.song.id === openId);
      const next = Math.max(0, Math.min(visible.length - 1, (at < 0 ? -1 : at) + delta));
      setOpenId(visible[next].song.id);
      list.current?.scrollToIndex({ index: next, viewPosition: 0.4, animated: true });
    },
    [visible, openId],
  );

  // Teclado (web, computador). As setas são do editor da letra quando ele
  // está à vista; j/k movem sempre na lista.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined" || !wide) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping()) {
        if (e.key === "Escape") (document.activeElement as HTMLElement | null)?.blur?.();
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      const editorOwnsArrows = tab === "lyrics" && openRow != null;
      if (mod && (e.key === "a" || e.key === "A")) {
        e.preventDefault();
        setSelecting(true);
        setChecked(new Set(visible.map((r) => r.song.id)));
        return;
      }
      if (mod || e.altKey) return;
      switch (e.key) {
        case "j":
          moveCursor(1);
          break;
        case "k":
          moveCursor(-1);
          break;
        case "ArrowDown":
          if (editorOwnsArrows) return;
          moveCursor(1);
          break;
        case "ArrowUp":
          if (editorOwnsArrows) return;
          moveCursor(-1);
          break;
        case "x":
          if (openId != null) onCheck({ song: { id: openId } } as SongRowModel);
          break;
        case "f":
          search.current?.focus();
          break;
        case "1":
          setTab("lyrics");
          break;
        case "2":
          setTab("process");
          break;
        case "3":
          setTab("details");
          break;
        case "Escape":
          if (checked.size > 0) clearSelection();
          else if (filter !== "all") setFilter("all");
          else return;
          break;
        default:
          return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [wide, tab, openRow, visible, moveCursor, openId, onCheck, checked.size, clearSelection, filter]);

  const bulk = async (stage: Stage) => {
    if (stage === "refine") {
      // "Tempos": sincronizar as só-texto, acertar as sincronizadas.
      const sync = checkedRows.filter((r) => timingStage(r) === "sync").map((r) => r.song.id);
      const refine = checkedRows.filter((r) => timingStage(r) === "refine").map((r) => r.song.id);
      if (sync.length) await run(sync, "sync");
      if (refine.length) await run(refine, "refine");
      return;
    }
    await run(checkedRows.map((r) => r.song.id), stage);
  };

  const runBulkDelete = async () => {
    setDeleting(true);
    try {
      for (const row of checkedRows) await deleteSong.mutateAsync(row.song.id);
      haptics.success();
      clearSelection();
    } catch (e) {
      notify({ text: errorMessage(e), tone: "bad" });
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  const renderRow = useCallback(
    ({ item }: { item: SongRowModel }) => (
      <Row
        row={item}
        wide={wide}
        cols={cols}
        selected={wide && item.song.id === openId}
        checked={checked.has(item.song.id)}
        selecting={selecting}
        gutter={gutter}
        onPress={onPress}
        onLongPress={onLongPress}
        onCheck={onCheck}
      />
    ),
    [wide, cols, openId, checked, selecting, gutter, onPress, onLongPress, onCheck],
  );

  const title = t("components.music.Settings.SongsPage.title");

  if (songsQuery.isLoading || songsQuery.error) {
    return (
      <View style={{ flex: 1, backgroundColor: tokens.background, paddingTop: topPadding, gap: 20 }}>
        <PageTitle style={{ paddingHorizontal: gutter }}>{title}</PageTitle>
        <PageState loading={songsQuery.isLoading} error={songsQuery.error} onRetry={() => void songsQuery.refetch()} skeleton={<ListSkeleton rows={10} />} />
      </View>
    );
  }

  const running = ops.filter(isActive).length;
  const sortLabel = `${tm(`sort.${sort.key}`)} ${sort.desc ? "↓" : "↑"}`;

  const sortButton = (
    <Btn
      small
      label={sortLabel}
      onPress={() =>
        setSort((s) => {
          // Cada toque: a mesma chave ao contrário, depois a seguinte.
          if (s.desc) return { key: s.key, desc: false };
          const next = SORTS[(SORTS.indexOf(s.key) + 1) % SORTS.length];
          return { key: next, desc: next === "added" || next === "updated" };
        })
      }
    />
  );

  const header = (
    <View style={{ gap: 12, paddingHorizontal: wide ? 16 : gutter, paddingBottom: 10, paddingTop: wide ? 4 : 0 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <PageTitle style={{ flex: 1 }}>{title}</PageTitle>
        {running > 0 ? <StatusChip tone="run" label={`${tm("filters.running")} · ${running}`} /> : null}
      </View>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <View
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            height: 36,
            paddingHorizontal: 10,
            borderRadius: RADIUS,
            borderWidth: 1,
            borderColor: tokens.input,
            backgroundColor: tokens.card,
          }}
        >
          <Icon name="search" size={16} color={tokens.mutedForeground} />
          <TextInput
            ref={search}
            value={query}
            onChangeText={setQuery}
            placeholder={t("native.settings.songs.search")}
            placeholderTextColor={tokens.mutedForeground}
            autoCorrect={false}
            style={{ flex: 1, color: tokens.foreground, fontSize: 14, height: 34 }}
          />
          {query ? (
            <Pressable onPress={() => setQuery("")} hitSlop={8} accessibilityRole="button">
              <Icon name="x" size={14} color={tokens.mutedForeground} />
            </Pressable>
          ) : null}
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {PROBLEM_FILTERS.map((f) => (
          <Pill key={f} label={tm(`filters.${f}`)} count={counts[f]} active={filter === f} onPress={() => setFilter(f === filter ? "all" : f)} />
        ))}
      </ScrollView>
      {checked.size > 0 ? (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 6,
            padding: 8,
            borderRadius: RADIUS + 2,
            backgroundColor: tokens.secondary,
          }}
        >
          <Text style={{ color: tokens.foreground, fontSize: 13, fontWeight: "700", marginRight: 4 }}>
            {tm("selection.selected", { count: checked.size })}
          </Text>
          <Btn small variant="subtle" icon="clock" label={tm("stageShort.refine")} hint={tm("desc.refine")} onPress={() => void bulk("refine")} busy={busy?.startsWith("refine") || busy?.startsWith("sync")} />
          <Btn small variant="subtle" icon="refresh-cw" label={tm("stageShort.align")} hint={tm("desc.align")} onPress={() => void bulk("align")} busy={busy?.startsWith("align")} />
          <Btn small variant="subtle" icon="audio-waveform" label={tm("stageShort.separate")} hint={tm("desc.separate")} onPress={() => void bulk("separate")} busy={busy?.startsWith("separate")} />
          <Btn small variant="subtle" icon="sparkles" label={tm("stageShort.transcribe")} hint={tm("desc.transcribe")} onPress={() => void bulk("transcribe")} busy={busy?.startsWith("transcribe")} />
          <Btn small variant="subtle" icon="audio-waveform" label={tm("stageShort.analysis")} hint={tm("desc.analysis")} onPress={() => void bulk("analysis")} busy={busy?.startsWith("analysis")} />
          {IMPORT_ACTIONS_AVAILABLE ? <SearchLyricsAgain compact songIds={checkedRows.map((r) => r.song.id)} notify={notify} /> : null}
          <View style={{ flex: 1 }} />
          <Btn small variant="danger" icon="trash" label={t(`${TABLE_KEY}.deleteSelected`)} onPress={() => setConfirmDelete(true)} />
          <Btn small icon="x" label={tm("selection.clear")} onPress={clearSelection} hint="Esc" />
        </View>
      ) : wide ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ flex: 1, color: tokens.mutedForeground, fontSize: 12, fontVariant: ["tabular-nums"] }}>
            {t("native.downloads.songCount", { count: visible.length })}
            {hasNextPage || index.isFetching ? " …" : ""}
          </Text>
          {sortButton}
          {visible.length > 0 ? (
            <Btn small label={tm("selection.selectAll", { count: visible.length })} onPress={() => setChecked(new Set(visible.map((r) => r.song.id)))} hint="⌘A" />
          ) : null}
          <Btn small label={t("native.settings.advanced")} onPress={() => setToolOpen(true)} />
        </View>
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ flex: 1, color: tokens.mutedForeground, fontSize: 12 }}>
            {t("native.downloads.songCount", { count: visible.length })}
            {hasNextPage || index.isFetching ? " …" : ""}
          </Text>
          {sortButton}
          <Btn
            small
            label={selecting ? t("native.settings.songs.selectionCancel") : t("native.settings.songs.selectionStart")}
            onPress={() => (selecting ? clearSelection() : setSelecting(true))}
          />
        </View>
      )}
      {index.error ? (
        <Pressable onPress={() => void index.refetch()}>
          <Text style={{ color: tokens.mutedForeground, fontSize: 12 }}>
            {errorMessage(index.error)} · {tm("retry")}
          </Text>
        </Pressable>
      ) : null}
      {wide ? (
        <View style={{ flexDirection: "row", gap: 12, paddingHorizontal: 12, paddingTop: 4 }}>
          <View style={{ width: 18 }} />
          <View style={{ width: 36 }} />
          <ColHead label={tm("col.title")} flex onPress={() => setSort((s) => ({ key: "title", desc: s.key === "title" ? !s.desc : false }))} />
          {cols.album ? (
            <ColHead label={tm("col.album")} width={cols.albumWidth} onPress={() => setSort((s) => ({ key: "album", desc: s.key === "album" ? !s.desc : false }))} />
          ) : null}
          {cols.chips ? (
            <>
              <ColHead label={tm("col.lyrics")} width={132} onPress={() => setSort((s) => ({ key: "lyrics", desc: s.key === "lyrics" ? !s.desc : false }))} />
              <ColHead label={tm("col.voice")} width={112} />
              <ColHead label={tm("col.analysis")} width={106} />
            </>
          ) : (
            <ColHead label={tm("col.status")} width={84} onPress={() => setSort((s) => ({ key: "lyrics", desc: s.key === "lyrics" ? !s.desc : false }))} />
          )}
          <View style={{ width: 18 }} />
          <ColHead label={tm("col.duration")} width={40} onPress={() => setSort((s) => ({ key: "duration", desc: s.key === "duration" ? !s.desc : true }))} />
        </View>
      ) : null}
    </View>
  );

  const listView = (
    <FlatList
      ref={list}
      data={visible}
      keyExtractor={(r) => String(r.song.id)}
      renderItem={renderRow}
      getItemLayout={(_, i) => ({ length: wide ? 52 : 68, offset: (wide ? 52 : 68) * i, index: i })}
      initialNumToRender={20}
      windowSize={11}
      removeClippedSubviews
      onScrollToIndexFailed={() => {}}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: bottomPadding + 24 }}
      ListEmptyComponent={
        index.isLoading ? (
          <ListSkeleton rows={8} />
        ) : (
          <PageState loading={false} empty emptyIcon="music" emptyText={t(`${TABLE_KEY}.noMatchesInLibrary`)} />
        )
      }
      ListFooterComponent={isFetchingNextPage ? <ListSkeleton rows={3} /> : null}
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: tokens.background, paddingTop: topPadding }}>
      {wide ? (
        <View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            {header}
            {listView}
          </View>
          <View style={{ width: panelWidth, borderLeftWidth: 1, borderLeftColor: tokens.border }}>
            {openRow ? (
              <Inspector row={openRow} allRows={rows} tab={tab} onTab={setTab} wide onOpen={open} notify={notify} />
            ) : (
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
                <Text style={{ color: tokens.mutedForeground, fontSize: 14, textAlign: "center" }}>{tm("pick")}</Text>
              </View>
            )}
          </View>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          {header}
          {listView}
        </View>
      )}

      {!wide ? (
        <Modal visible={openRow != null} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpenId(null)}>
          {openRow ? (
            <View style={{ flex: 1, backgroundColor: tokens.background, paddingTop: Platform.OS === "android" ? 12 : 0 }}>
              <Inspector row={openRow} allRows={rows} tab={tab} onTab={setTab} wide={false} onClose={() => setOpenId(null)} onOpen={open} notify={notify} />
              <Toast toast={toast} onDone={clearToast} />
            </View>
          ) : null}
        </Modal>
      ) : null}

      <Toast toast={toast} onDone={clearToast} />

      <MetadataModifierDialog visible={toolOpen} onClose={() => setToolOpen(false)} />
      <ConfirmDialog
        visible={confirmDelete}
        title={checkedRows.length === 1 ? t(`${DELETE_KEY}.areYouSure`) : t(`${DELETE_KEY}.areYouSureMultiple`, { count: checkedRows.length })}
        message={
          checkedRows.length === 1
            ? t(`${DELETE_KEY}.areYouSureDescription`, { title: checkedRows[0]?.song.title ?? "" })
            : t(`${DELETE_KEY}.areYouSureDescriptionMultiple`, { count: checkedRows.length })
        }
        confirmLabel={t(`${DELETE_KEY}.delete`)}
        destructive
        pending={deleting}
        onConfirm={() => void runBulkDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </View>
  );
}

const ColHead = ({
  label,
  flex = false,
  width,
  onPress,
}: {
  label: string;
  flex?: boolean;
  width?: number;
  onPress?: () => void;
}) => {
  const { tokens } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={{ flex: flex ? 1 : undefined, width }}>
      <Text numberOfLines={1} style={{ color: tokens.mutedForeground, fontSize: 11, fontWeight: "700", letterSpacing: 0.5, textTransform: "uppercase" }}>
        {label}
      </Text>
    </Pressable>
  );
};
