/**
 * Queue (FR-72/73), page 1 of the (player) pager.
 *
 * Três secções (auditoria 2026-12-12, melhoria 04 - «A seguir» literal):
 *
 *  - «Já ouvidas», recolhida por defeito: o que ficou antes do cursor;
 *  - «Agora»: a ocorrência do CURSOR (`queueIndex`), com a origem e a
 *    posição. Numa fila A, B, A só uma das duas é a activa; a comparação por
 *    id marcava as duas, e a lista inteira passava por «A seguir»;
 *  - «A seguir»: só o futuro, com a contagem e o tempo até ao fim quando
 *    todas as durações são conhecidas.
 *
 * Every callback still speaks VISIBLE indices (`queueOrder` positions),
 * exactly like the queue quartet ops; queueSections.ts maps each section's
 * row back to its visible index (and is where the tests live):
 *
 *  - tapping the current row toggles playback, any other row jumps to it;
 *  - the active row can never be removed (queueOps refuses it anyway, this
 *    just keeps the affordance honest);
 *  - jam proposals carry their proposer attribution (SongRow renders the
 *    `@handle` suffix) and cannot be removed either, since the host queue
 *    owns them;
 *  - drag on the grip reorders «A seguir» through
 *    `reorderQueue(fromVisible, toVisible)`;
 *  - removing offers «Desfazer», which re-adds the song and moves it back to
 *    its visible index (only while the queue is still the one it left).
 *
 * The quartet is read through `remote/mirror`: while controlling another
 * device this list IS the remote queue, which is also the list the visible
 * indices in every callback refer to server-side (FR-109).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Pressable, Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { useDiscoveryCopy } from "@/features/discovery/copy";
import { closePlayerSheet } from "./sheet/sheetStore";
import { useLikedIds } from "@/api/queries/likedSongs";
import { getTransport } from "@/contracts/transport";
import type { SongMenuItem } from "@/contracts/songMenu";
import type { LoopMode, QueueContext } from "@/domain/playback";
import { isDjClip, type Song } from "@/domain/song";
import { useT } from "@/i18n";
import { useJamStore } from "@/jam/store";
import { getRecentCollections } from "@/lib/recentCollections";
import { getPlaybackView, usePlaybackView } from "@/remote/mirror";
import { useTheme } from "@/theme/provider";
import { EmptyState, Icon, SongRow, SongTable, type IconName } from "@/ui";
import { DjQueue } from "@/features/dj/DjQueue";
import { useDjStation } from "@/features/dj/station";
import { pageType, useGutter } from "@/ui/page";
import { haptics } from "@/lib/haptics";
import {
  hoursMinutes,
  recentHistory,
  remainingSeconds,
  removedEntry,
  splitQueue,
  undoPlan,
  upcomingToVisible,
  visibleQueue,
  type QueueSections,
  type RemovedEntry,
} from "./queueSections";

const QP = "components.music.QueuePanel";
const K = "native.player";
const NP = "components.music.NowPlayingSheet";

/** Quantas «Já ouvidas» se montam (fora da lista virtualizada). */
const HISTORY_LIMIT = 50;
/** Quanto tempo o «Desfazer» fica à espera. */
const UNDO_MS = 6000;

/** Web parity (BottomBar.handleLoopModeClick): None -> All -> One -> None. */
const nextLoopMode = (mode: LoopMode): LoopMode =>
  mode === "none" ? "all" : mode === "all" ? "one" : "none";

const LOOP_STATE_KEY: Record<LoopMode, string> = {
  none: `${K}.loopOff`,
  all: `${K}.loopAll`,
  one: `${K}.loopOne`,
};

const SOURCE_KIND_KEY: Record<QueueContext["kind"], string> = {
  playlist: `${K}.queueSourcePlaylist`,
  album: `${K}.queueSourceAlbum`,
  liked: `${K}.queueSourceLiked`,
  mix: `${K}.queueSourceMix`,
  radio: `${K}.queueSourceRadio`,
};

/**
 * Baralhar e repetir no topo de «A seguir»: ícones simples (redesenho
 * 2026-11-04; eram cápsulas). Aceso = branco com um ponto por baixo;
 * apagado = cinzento. O estado também se diz pela voz (repetir uma ≠
 * repetir todas, que o ícone só distingue por um "1" pequeno).
 */
const QueueToggle = ({
  icon,
  active,
  label,
  valueText,
  onPress,
}: {
  icon: IconName;
  active: boolean;
  label: string;
  valueText?: string;
  onPress: () => void;
}) => {
  const { tokens } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      accessibilityValue={valueText ? { text: valueText } : undefined}
      onPress={() => {
        haptics.select();
        onPress();
      }}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Icon name={icon} size={20} color={active ? tokens.foreground : tokens.mutedForeground} />
      <View
        style={{
          position: "absolute",
          bottom: 4,
          width: 4,
          height: 4,
          borderRadius: 2,
          backgroundColor: active ? tokens.foreground : "transparent",
        }}
      />
    </Pressable>
  );
};

const SectionLabel = ({ children }: { children: string }) => {
  const { tokens } = useTheme();
  return (
    <Text
      accessibilityRole="header"
      style={[pageType.section, { color: tokens.foreground, fontSize: 18 }]}
    >
      {children}
    </Text>
  );
};

/** "48 min" / "1 h 12 min". */
const useFormatRemaining = () => {
  const t = useT();
  return useCallback(
    (seconds: number) => {
      const { hours, minutes } = hoursMinutes(seconds);
      return hours > 0
        ? t(`${K}.durationHoursMinutes`, { hours, minutes })
        : t(`${K}.durationMinutes`, { minutes });
    },
    [t],
  );
};

/**
 * "12 músicas · 48 min até ao fim". Folha própria: a posição muda 4 vezes
 * por segundo e só esta linha precisa dela (arredondada ao meio minuto, para
 * nem esta re-renderizar a cada tick).
 */
const UpNextMeta = ({ sections }: { sections: QueueSections }) => {
  const t = useT();
  const { tokens } = useTheme();
  const formatRemaining = useFormatRemaining();
  const halfMinutes = usePlaybackView((v) => Math.floor(v.position / 30));
  const duration = usePlaybackView((v) => v.duration);
  const remaining = remainingSeconds(sections, halfMinutes * 30, duration);
  const parts = [t(`${K}.queueSongCount`, { count: sections.upcoming.length })];
  if (remaining != null && sections.upcoming.length > 0) {
    parts.push(t(`${K}.queueRemaining`, { time: formatRemaining(remaining) }));
  }
  return (
    <Text style={[pageType.meta, { color: tokens.mutedForeground }]} numberOfLines={1}>
      {parts.join(" · ")}
    </Text>
  );
};

const useQueueSource = (): string | null => {
  const t = useT();
  const context = usePlaybackView((v) => v.queueContext);
  return useMemo(() => {
    if (!context) return null;
    const recent = getRecentCollections().find(
      (entry) => entry.kind === context.kind && entry.key === context.key,
    );
    return recent?.title || t(SOURCE_KIND_KEY[context.kind]);
  }, [context, t]);
};

export default function QueueBody() {
  const router = useRouter();
  const discovery = useDiscoveryCopy();
  const jam = useJamStore(s => !!s.jam);
  const localMix = usePlaybackView(v => !v.passive && v.queueContext?.kind !== "album");
  const t = useT();
  const { tokens } = useTheme();
  const queue = usePlaybackView((v) => v.queue);
  const queueOrder = usePlaybackView((v) => v.queueOrder);
  const queueIndex = usePlaybackView((v) => v.queueIndex);
  const playing = usePlaybackView((v) => v.playing);
  const shuffle = usePlaybackView((v) => v.shuffle);
  const loopMode = usePlaybackView((v) => v.loopMode);
  const djActive = useDjStation((state) => state.active);
  const likedIds = useLikedIds();
  const source = useQueueSource();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [removed, setRemoved] = useState<RemovedEntry | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // As linhas fora da tabela («Agora», «Já ouvidas») alinham com as dela.
  const rowInset = Math.max(0, useGutter() - 12);

  // Visible order: what the user sees IS the play order under shuffle.
  const sections = useMemo(
    () => splitQueue(visibleQueue(queue, queueOrder), queueIndex),
    [queue, queueOrder, queueIndex],
  );
  const likedSet = useMemo(() => new Set(likedIds.data ?? []), [likedIds.data]);

  useEffect(
    () => () => {
      if (undoTimer.current) clearTimeout(undoTimer.current);
    },
    [],
  );

  const removeAt = useCallback(
    (song: Song, visibleIndex: number) => {
      const entry = removedEntry(song, visibleIndex, sections.total);
      getTransport().removeFromQueue(visibleIndex);
      setRemoved(entry);
      if (undoTimer.current) clearTimeout(undoTimer.current);
      undoTimer.current = setTimeout(() => setRemoved(null), UNDO_MS);
      AccessibilityInfo.announceForAccessibility(t(`${K}.queueRemoved`, { title: song.title }));
    },
    [sections.total, t],
  );

  const undoRemove = useCallback(() => {
    if (!removed) return;
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setRemoved(null);
    // Lido na hora, não do render: o comando anterior pode já ter mudado a fila.
    const plan = undoPlan(removed, getPlaybackView().queueOrder.length);
    if (!plan) return;
    haptics.select();
    const transport = getTransport();
    transport.addToQueue(plan.add);
    transport.reorderQueue(plan.from, plan.to);
  }, [removed]);

  const currentIndex = sections.current?.visibleIndex ?? -1;
  const removeAction = useCallback(
    (song: Song, visibleIndex: number): SongMenuItem => ({
      id: "removeFromQueue",
      labelKey: `${QP}.remove`,
      icon: "x",
      disabled: visibleIndex === currentIndex || !!song.jam_song || isDjClip(song),
      onPress: () => removeAt(song, visibleIndex),
    }),
    [removeAt, currentIndex],
  );

  const playVisible = useCallback(
    (visibleIndex: number) => {
      if (visibleIndex === currentIndex) {
        getTransport().toggle();
        return;
      }
      getTransport().setQueueIndex(visibleIndex);
    },
    [currentIndex],
  );

  const upcomingActions = useCallback(
    (song: Song, i: number): SongMenuItem[] => [removeAction(song, upcomingToVisible(sections, i))],
    [removeAction, sections],
  );
  const onPlayUpcoming = useCallback(
    (_song: Song, i: number) => playVisible(upcomingToVisible(sections, i)),
    [playVisible, sections],
  );
  const onReorderUpcoming = useCallback(
    (from: number, to: number) =>
      getTransport().reorderQueue(upcomingToVisible(sections, from), upcomingToVisible(sections, to)),
    [sections],
  );

  const current = sections.current;
  const currentActions = useMemo(
    () => (current ? [removeAction(current.song, current.visibleIndex)] : []),
    [current, removeAction],
  );

  if (!current) {
    return (
      <View style={{ flex: 1, justifyContent: "center" }}>
        <EmptyState icon="list-music" text={t(`${QP}.empty`)} />
      </View>
    );
  }

  // Com a estacao no ar a fila e dele, e uma fila dele nao se arrasta nem
  // se baralha: a vista propria vive em features/dj/DjQueue.
  if (djActive) return <DjQueue />;

  const history = historyOpen ? recentHistory(sections, HISTORY_LIMIT) : null;
  const positionText = t(`${K}.queuePosition`, {
    position: current.visibleIndex + 1,
    total: sections.total,
  });

  const header = (
    <View>
      {sections.history.length > 0 ? (
        <View style={{ paddingBottom: 8 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: historyOpen }}
            accessibilityLabel={`${t(`${K}.queueHistory`)}, ${t(`${K}.queueSongCount`, {
              count: sections.history.length,
            })}`}
            accessibilityHint={t(historyOpen ? `${K}.queueHistoryHide` : `${K}.queueHistoryShow`)}
            onPress={() => {
              haptics.select();
              setHistoryOpen((open) => !open);
            }}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              minHeight: 44,
              paddingHorizontal: 20,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Text style={[pageType.label, { color: tokens.mutedForeground, flex: 1 }]}>
              {t(`${K}.queueHistory`)} ·{" "}
              {t(`${K}.queueSongCount`, { count: sections.history.length })}
            </Text>
            <Icon
              name={historyOpen ? "chevron-down" : "chevron-right"}
              size={16}
              color={tokens.mutedForeground}
            />
          </Pressable>
          {history ? (
            <View>
              {history.hidden > 0 ? (
                <Text
                  style={[
                    pageType.meta,
                    { color: tokens.mutedForeground, paddingHorizontal: 20, paddingBottom: 4 },
                  ]}
                >
                  {t(`${K}.queueHistoryHidden`, { count: history.hidden })}
                </Text>
              ) : null}
              {history.entries.map((entry) => (
                <HistoryRow
                  key={`h${entry.visibleIndex}`}
                  song={entry.song}
                  visibleIndex={entry.visibleIndex}
                  liked={likedSet.has(entry.song.id)}
                  removeAction={removeAction}
                  inset={rowInset}
                  onPlay={playVisible}
                />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={{ paddingHorizontal: 20, paddingBottom: 2 }}>
        <SectionLabel>{t(`${K}.queueNow`)}</SectionLabel>
        <Text
          numberOfLines={1}
          style={[pageType.meta, { color: tokens.mutedForeground, marginTop: 2 }]}
        >
          {source ? `${t(`${NP}.playingFrom`)} ${source} · ${positionText}` : positionText}
        </Text>
      </View>
      <View style={{ marginHorizontal: rowInset }}>
      <SongRow
        song={current.song}
        index={current.visibleIndex}
        columns={["title", "duration"]}
        liked={likedSet.has(current.song.id)}
        isCurrent
        isPlaying={playing}
        surface="queue"
        extraActions={currentActions}
        onPlay={() => playVisible(current.visibleIndex)}
      />
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          paddingLeft: 20,
          paddingRight: 12,
          paddingTop: 14,
          paddingBottom: 4,
        }}
      >
        <View style={{ flex: 1 }}>
          <SectionLabel>{t(`${K}.upNext`)}</SectionLabel>
          <UpNextMeta sections={sections} />
        </View>
        {localMix && !jam && sections.upcoming.length >= 2 && <Pressable
          onPress={() => { closePlayerSheet(); router.push("/journey" as Href); }}
          accessibilityRole="link" accessibilityLabel={discovery.journey}
          style={{ minHeight: 44, paddingHorizontal: 8, justifyContent: "center" }}>
          <Text style={{ color: tokens.foreground, fontWeight: "600", fontSize: 14 }}>{discovery.journey}</Text>
        </Pressable>}
        <QueueToggle
          icon="shuffle"
          active={shuffle}
          label={t(`${NP}.shuffle`)}
          onPress={() => getTransport().setShuffle(!shuffle)}
        />
        <QueueToggle
          icon={loopMode === "one" ? "repeat-1" : "repeat"}
          active={loopMode !== "none"}
          label={t(`${NP}.loop`)}
          valueText={t(LOOP_STATE_KEY[loopMode])}
          onPress={() => getTransport().setLoopMode(nextLoopMode(loopMode))}
        />
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <SongTable
        songs={sections.upcoming}
        columns={["index", "title", "duration"]}
        likedIds={likedSet}
        // O destaque vive na linha «Agora»: um id repetido mais à frente não
        // é a faixa que toca.
        currentSongId={null}
        isPlaying={playing}
        surface="queue"
        showHeader={false}
        header={header}
        emptyComponent={
          <Text
            style={[
              pageType.meta,
              { color: tokens.mutedForeground, paddingHorizontal: 20, paddingVertical: 12 },
            ]}
          >
            {t(`${K}.queueUpNextEmpty`)}
          </Text>
        }
        onPlay={onPlayUpcoming}
        extraActionsFor={upcomingActions}
        onReorder={onReorderUpcoming}
        contentBottomPadding={removed ? 80 : 24}
      />
      {removed ? (
        <View
          accessibilityLiveRegion="polite"
          style={{
            position: "absolute",
            left: 16,
            right: 16,
            bottom: 12,
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingLeft: 16,
            paddingRight: 6,
            minHeight: 48,
            borderRadius: 12,
            backgroundColor: tokens.card,
            borderWidth: 1,
            borderColor: tokens.border,
          }}
        >
          <Text numberOfLines={1} style={[pageType.meta, { color: tokens.foreground, flex: 1 }]}>
            {t(`${K}.queueRemoved`, { title: removed.song.title })}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(`${K}.queueUndo`)}
            onPress={undoRemove}
            hitSlop={6}
            style={({ pressed }) => ({
              minHeight: 44,
              paddingHorizontal: 12,
              justifyContent: "center",
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Text style={[pageType.label, { color: tokens.foreground, fontSize: 15 }]}>
              {t(`${K}.queueUndo`)}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/** Uma linha de «Já ouvidas»: tocar volta a ela, o menu deixa removê-la. */
const HistoryRow = ({
  song,
  visibleIndex,
  liked,
  removeAction,
  inset,
  onPlay,
}: {
  song: Song;
  visibleIndex: number;
  liked: boolean;
  removeAction: (song: Song, visibleIndex: number) => SongMenuItem;
  inset: number;
  onPlay: (visibleIndex: number) => void;
}) => {
  const actions = useMemo(
    () => [removeAction(song, visibleIndex)],
    [removeAction, song, visibleIndex],
  );
  return (
    <View style={{ opacity: 0.72, marginHorizontal: inset }}>
      <SongRow
        song={song}
        index={visibleIndex}
        columns={["title", "duration"]}
        liked={liked}
        surface="queue"
        extraActions={actions}
        onPlay={() => onPlay(visibleIndex)}
      />
    </View>
  );
};
