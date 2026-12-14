import React, { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useIsFocused, useRouter } from "expo-router";
import { useQueries, useQueryClient, type Query } from "@tanstack/react-query";
import { useSessionStore } from "@/auth/session";
import { isOfflineNow } from "@/contracts/offlineFallback";
import { getTransport } from "@/contracts/transport";
import { songArtworkSource } from "@/domain/artwork";
import { formatArtists } from "@/domain/format";
import type { Song } from "@/domain/song";
import { fetchSongAnalysis, type AnalysisResult } from "@/features/viz/analysis";
import { useT } from "@/i18n";
import { haptics } from "@/lib/haptics";
import { getPlaybackView, usePlaybackView } from "@/remote/mirror";
import { useTheme } from "@/theme/provider";
import { ACCENT } from "@/theme/tokens";
import { ArtworkImage } from "@/ui";
import { Reveal } from "@/ui/motion";
import { TempoCurve } from "./TempoCurve";
import { Action, Page, Progress } from "./Controls";
import { useDiscoveryCopy } from "./copy";
import { planJourney, tempo, personalSong, previewStart, type Direction } from "./model";
import { account, canPlayLocally, useLocalPlayback, usePreview } from "./usePreview";

// Returning from another page still offers undo. A new queue or any edit
// invalidates the association automatically, even with repeated song IDs.
const revisions = new WeakMap<number[], { before: number[]; index: number; direction: Direction }>();

export default function Journey() {
  const t = useDiscoveryCopy();
  const local = useLocalPlayback();
  const router = useRouter();
  const translate = useT();
  const order = usePlaybackView(v => v.queueOrder);
  const index = usePlaybackView(v => v.queueIndex);
  const song = usePlaybackView(v => v.song);
  const album = usePlaybackView(v => v.queueContext?.kind === "album");
  const { tokens } = useTheme();
  return (
    <Page title={t.journey}>
      {!local || !song || album || order.length - index < 3 ?
        <>
          <Text style={{ color: tokens.mutedForeground, fontSize: 17, lineHeight: 25 }}>
            {!local ? t.unavailable : album ? t.hint : t.noQueue}
          </Text>
          {local && <Action label={translate("native.shell.tabLibrary")} icon="library" onPress={() => router.push("/library")} />}
        </> :
        <Planner key={index} order={order} index={index} current={song} />}
    </Page>
  );
}

function Planner({ order, index, current }: { order: number[]; index: number; current: Song }) {
  const queue = usePlaybackView(v => v.queue);
  const t = useDiscoveryCopy();
  const { tokens, scheme } = useTheme();
  const accent = ACCENT[scheme];
  const preview = usePreview();
  const revision = revisions.get(order);
  const undo = revision?.index === index ? revision : null;
  const [direction, setDirection] = useState<Direction>(undo?.direction ?? "rise");
  const [changed, setChanged] = useState(false);
  const focused = useIsFocused();
  const owner = useSessionStore(account);

  // The library BPM field is often absent. Reuse cached visualizer analysis
  // and start at most four new analyses, only after an explicit request.
  const [request, setRequest] = useState<number[] | null>(null);
  const unknown = useMemo(() => {
    const base = planJourney(queue, order, index, "rise", false);
    return Array.from(new Set(order.slice(index, base.end)
      .filter((_, i) => !base.pinned.has(i + index))
      .map(i => queue[i]).filter((s): s is Song => !!owner && !!s && !tempo(s) && personalSong(s, owner))
      .map(s => s.id)));
  }, [queue, order, index, owner]);
  const client = useQueryClient();
  const analyses = useQueries({
    queries: unknown.map((id, i) => ({
      queryKey: ["songs", "analysis", String(id)],
      queryFn: () => fetchSongAnalysis(id),
      staleTime: Infinity,
      enabled: i < 4 && focused && request === order && !isOfflineNow(),
      retry: false,
      refetchInterval: (query: Query<AnalysisResult>) => query.state.data?.status === "pending" && query.state.dataUpdateCount < 7 ? 6000 : false,
    })),
    combine: results => results.map(q => ({
      fetching: q.isFetching,
      pending: q.data?.status === "pending",
      bpm: q.data?.status === "ready" ? q.data.data.bpm : null,
    })),
  });
  const busy = request === order && analyses.slice(0, 4).some((q, i) => q.fetching ||
    (q.pending && (client.getQueryState(["songs", "analysis", String(unknown[i])])?.dataUpdateCount ?? 0) < 7));
  const { bpm, plan, proposed, upcoming } = useMemo(() => {
    const bpm = (s?: Song) => {
      if (!s) return null;
      const value = tempo(s) ?? analyses[unknown.indexOf(s.id)]?.bpm;
      return value && Number.isFinite(value) && value > 0 ? value : null;
    };
    const plan = planJourney(queue, order, index, direction, false, bpm);
    const proposed = undo ? order : plan.next;
    const upcoming = proposed.slice(index + 1, plan.end).map(i => queue[i]!);
    return { bpm, plan, proposed, upcoming };
  }, [analyses, unknown, queue, order, index, direction, undo]);
  const chartStep = preview.status?.step;
  const curve = useMemo(() => <TempoCurve values={[current, ...upcoming].map(bpm)} step={chartStep} />,
    [current, upcoming, bpm, chartStep]);
  const two = [current, ...upcoming.slice(0, 2)];
  const canPreview = !!owner && two.every(s => personalSong(s, owner));
  const samples = two.map(song => ({ song, seconds: 4, start: previewStart(song.duration, 4) }));

  const apply = () => {
    preview.stop();
    const view = getPlaybackView();
    if (!canPlayLocally() || view.queueIndex !== index || view.queueOrder !== order ||
        !getTransport().applyJourney?.(order, undo ? undo.before : proposed)) {
      setChanged(true);
      return;
    }
    const result = getPlaybackView().queueOrder;
    if (!undo) revisions.set(result, { before: order, index, direction });
    setChanged(false);
    haptics.success();
  };

  return (
    <>
      <Text numberOfLines={2} style={{ color: tokens.foreground, fontWeight: "700", fontSize: 22, letterSpacing: -0.5 }}>
        {t.after(current.title)}
      </Text>
      {!undo && <View style={{ flexDirection: "row", padding: 4, borderRadius: 16, backgroundColor: tokens.secondary }}>
        {(["rise", "steady", "ease"] as const).map(d => (
          <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: direction === d }}
            onPress={() => { preview.stop(); setDirection(d); setChanged(false); haptics.select(); }}
            style={{ flex: 1, justifyContent: "center", minHeight: 44, backgroundColor: d === direction ? tokens.card : "transparent", borderRadius: 13 }}>
            <Text style={{ color: d === direction ? accent.ink : tokens.mutedForeground, textAlign: "center", fontSize: 15, fontWeight: "700" }}>{t[d]}</Text>
          </Pressable>
        ))}
      </View>}
      {curve}
      <Text style={{ color: tokens.mutedForeground, lineHeight: 21, fontSize: 15 }} accessibilityLiveRegion="polite">
        {changed ? t.changed : undo ? t.applied : plan.movable < 2 ? t.noTempo : !plan.changed ? t.ready : t.hint}
      </Text>
      {!undo && !isOfflineNow() && unknown.length > 0 && request !== order && analyses.some(q => !q.bpm) &&
        <Action label={t.analyse} icon="audio-waveform" onPress={() => { preview.stop(); setRequest(order); }} />}
      {busy && <Action label={t.analysing} busy disabled onPress={() => {}} />}
      {canPreview && !busy && (plan.movable >= 2 || undo) &&
        <Action label={preview.status ? t.stop : t.preview} icon={preview.status ? "pause" : "play"}
          busy={preview.status?.loading} onPress={() => preview.toggle(samples)} />}
      {preview.status && <>
        <Progress progress={preview.status.progress} />
        <Text numberOfLines={1} style={{ color: accent.ink }}>{two[preview.status.step]?.title}</Text>
      </>}
      {preview.error && <Text accessibilityRole="alert" style={{ color: tokens.mutedForeground }}>{t.failed}</Text>}
      {!busy && (undo || plan.changed) &&
        <Action label={undo ? t.undo : t.apply} primary={!undo} icon={undo ? "history" : "check"} onPress={apply} />}
      <View style={{ gap: 12 }}>
        {upcoming.map((song, i) => {
          const slot = index + 1 + i;
          const value = bpm(song);
          const moved = proposed[slot] !== order[slot];
          return (
            <Reveal key={slot + "-" + proposed[slot]} order={Math.min(i, 4)} duration={250} distance={7}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <ArtworkImage size={48} source={songArtworkSource(song)} songId={song.id} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ color: tokens.foreground, fontSize: 16, fontWeight: "600" }} numberOfLines={1}>{song.title}</Text>
                  <Text style={{ color: tokens.mutedForeground, fontSize: 13 }} numberOfLines={1}>{formatArtists(song)}</Text>
                </View>
                <View style={{ alignItems: "flex-end", maxWidth: "32%", gap: 3 }}>
                  {!!value && <Text style={{ color: moved ? accent.ink : tokens.mutedForeground, fontVariant: ["tabular-nums"], fontSize: 13 }}>
                    {Math.round(value)} BPM
                  </Text>}
                  {plan.pinned.has(slot) && <Text style={{ fontSize: 11, color: tokens.mutedForeground }}>{t.locked}</Text>}
                </View>
              </View>
            </Reveal>
          );
        })}
      </View>
    </>
  );
}
