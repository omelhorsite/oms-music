import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { formatDuration } from "@/domain/format";
import type { Song } from "@/domain/song";
import { setPlayerMode } from "@/features/player/mode";
import { Chip } from "@/features/player/sheetControls";
import { usePlayerSurfaceLive } from "@/features/player/sheet/liveSurface";
import { Waveform } from "@/features/viz/Waveform";
import { useSongAnalysis } from "@/features/viz/analysis";
import { haptics } from "@/lib/haptics";
import { MIN_AB_GAP_S } from "@/player/abLoop";
import { getPlayerEngine } from "@/player/register";
import { usePlayerStore } from "@/player/store";
import { getPlaybackView, usePlaybackView } from "@/remote/mirror";
import { useTheme } from "@/theme/provider";
import { BRAND, BRAND_LOGO } from "@/theme/tokens";
import { useReducedMotion } from "@/ui/motion";
import { useMomentCopy } from "./copy";
import { inBounds, makeMoment, sections, type Interval } from "./model";
import { playInterval, useCanMark } from "./playback";
import { updateMoment } from "./store";

function Selection({ song, duration, range, saved }: {
  song: Song; duration: number; range: Interval; saved: boolean;
}) {
  const reduce = useReducedMotion();
  const [collapse] = useState(() => new Animated.Value(0));
  const [width, setWidth] = useState(0);
  const position = usePlaybackView((v) => v.position);
  const left = width * range.start / duration;
  const span = Math.max(4, width * ((range.end ?? range.start) - range.start) / duration);
  useEffect(() => {
    collapse.stopAnimation();
    if (reduce || !saved) collapse.setValue(saved ? 1 : 0);
    else Animated.timing(collapse, {
      toValue: 1, duration: 360, useNativeDriver: Platform.OS !== "web",
    }).start();
    return () => collapse.stopAnimation();
  }, [collapse, reduce, saved]);
  return (
    <View accessible={false} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ height: 52, justifyContent: "center", overflow: "hidden" }}>
      <Waveform height={36} songId={song.id} fraction={0} />
      {width > 0 ? (
        <Animated.View style={{ position: "absolute", left, width: span, height: 46, overflow: "hidden",
          borderRadius: 6, backgroundColor: saved ? BRAND_LOGO : BRAND,
          justifyContent: "center", transform: [
            { translateX: collapse.interpolate({ inputRange: [0, 1], outputRange: [0, -(span - 4) / 2] }) },
            { scaleX: collapse.interpolate({ inputRange: [0, 1], outputRange: [1, 4 / span] }) },
          ] }}>
          <View style={{ width, left: -left }}>
            <Waveform height={36} songId={song.id} fraction={1} />
          </View>
        </Animated.View>
      ) : null}
      <View style={{ position: "absolute", left: Math.max(0, Math.min(width - 3, width * position / duration)),
        width: 3, borderRadius: 2, height: 50, backgroundColor: BRAND_LOGO }} />
    </View>
  );
}

function Adjust({ label, value, min, max, change }: {
  label: string; value: number; min: number; max: number; change: (seconds: number) => void;
}) {
  const { tokens } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Text style={{ color: tokens.mutedForeground, flex: 1 }}>{label}</Text>
      {[-1, 1].map((step) => {
        const next = Math.min(max, Math.max(min, value + step));
        const disabled = next === value;
        const text = step < 0 ? "−1 s" : "+1 s";
        return (
          <React.Fragment key={step}>
            {step > 0 ? <Text style={{ color: tokens.foreground, fontWeight: "700",
              fontVariant: ["tabular-nums"], minWidth: 62, textAlign: "center" }}>{formatDuration(value)}</Text> : null}
            <Pressable disabled={disabled} accessibilityRole="button"
              accessibilityLabel={label + " " + text} onPress={() => change(next)}
              style={({ pressed }) => ({ minWidth: 48, minHeight: 44, alignItems: "center", justifyContent: "center",
                opacity: disabled ? 0.3 : pressed ? 0.6 : 1 })}>
              <Text style={{ color: tokens.foreground, fontWeight: "600" }}>{text}</Text>
            </Pressable>
          </React.Fragment>
        );
      })}
    </View>
  );
}

export function MomentEditor({ song, inline = false }: { song: Song; inline?: boolean }) {
  const copy = useMomentCopy();
  const { tokens } = useTheme();
  const live = usePlayerSurfaceLive();
  const canMark = useCanMark();
  const duration = usePlaybackView((v) => v.duration || song.duration);
  if (!live) return null;
  if (!canMark || !(duration > 0)) return (
    <View style={{ gap: 12 }}>
      <Text style={{ color: tokens.foreground }}>{copy.local}</Text>
      {!inline ? <Chip label={copy.close} selected={false} onPress={() => setPlayerMode("artwork")} /> : null}
    </View>
  );
  const editor = <Editor song={song} duration={duration} />;
  return inline ? editor : <ScrollView contentContainerStyle={{ paddingVertical: 8, paddingHorizontal: 24 }}>{editor}</ScrollView>;
}

function Editor({ song, duration }: { song: Song; duration: number }) {
  const copy = useMomentCopy();
  const { tokens } = useTheme();
  const analysis = useSongAnalysis(song.id);
  const parts = sections(analysis.data?.status === "ready" ? analysis.data.data.sections : undefined, duration);
  const [anchor, setAnchor] = useState(() => getPlaybackView().position);
  const [manual, setManual] = useState<Interval | null>(null);
  const [message, setMessage] = useState("");
  const active = usePlayerStore((s) => s.abLoopA !== null && s.abLoopB !== null);
  const point = Math.max(0, Math.min(duration - 0.05, anchor));
  const suggested = parts.find((p) => p.start <= point && point < (p.end ?? duration));
  const range = manual ?? suggested ?? { start: point, end: null };
  const { start, end } = range;
  const saved = message === copy.saved;
  const change = (next: Interval | null) => {
    setManual(next);
    setMessage("");
  };
  const save = () => {
    if (!inBounds(range, duration) || !updateMoment(song.user_id, makeMoment(song, duration, range))) {
      setMessage(copy.failed);
      return;
    }
    setManual(range);
    haptics.success();
    setMessage(copy.saved);
    AccessibilityInfo.announceForAccessibility(copy.saved);
  };
  const play = (loop: boolean) => {
    if (!playInterval(song, range, loop)) setMessage(copy.unavailable);
  };
  return (
    <View style={{ gap: 10 }}>
      <Text numberOfLines={1} style={{ color: tokens.foreground, fontWeight: "700", fontSize: 20 }}>{song.title}</Text>
      <Selection song={song} duration={duration} range={range} saved={saved} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <Chip label={copy.instant} selected={end === null} onPress={() => change({ start: point, end: null })} />
        {parts.map((p, index) => (
          <Chip key={p.start} label={copy.part + " " + (index + 1)}
            selected={start === p.start && end === p.end} onPress={() => change(p)} />
        ))}
      </ScrollView>
      <Adjust label={copy.start} value={start} min={0} max={Math.max(0, end === null ? duration - 0.05 : end - MIN_AB_GAP_S)}
        change={(value) => change({ start: value, end })} />
      {end !== null ? (
        <Adjust label={copy.end} value={end} min={start + MIN_AB_GAP_S} max={duration}
          change={(value) => change({ start, end: value })} />
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <Chip label={copy.now} selected={false} onPress={() => {
          setAnchor(getPlaybackView().position);
          change(null);
        }} />
        {end === null && duration >= MIN_AB_GAP_S ? (
          <Chip label={copy.manual} selected={false} onPress={() => change({
            start: Math.min(start, duration - MIN_AB_GAP_S), end: Math.min(duration, start + 10),
          })} />
        ) : null}
        <Chip label={copy.play} selected={false} onPress={() => play(false)} />
        {active ? <Chip label={copy.resume} selected onPress={() => getPlayerEngine().clearAbLoop()} /> :
          end !== null ? <Chip label={copy.loop} selected={false} onPress={() => play(true)} /> : null}
      </View>
      <Pressable accessibilityRole="button" disabled={saved} onPress={save}
        style={({ pressed }) => ({ borderRadius: 24, minHeight: 46, paddingHorizontal: 14,
          justifyContent: "center", alignItems: "center", backgroundColor: saved ? BRAND : BRAND_LOGO,
          opacity: pressed ? 0.7 : 1 })}>
        <Text style={{ fontWeight: "700", color: saved ? "#fff" : "#24132a" }}>
          {saved ? copy.saved : copy.save}
        </Text>
      </Pressable>
      {message && !saved ? <Text accessibilityRole="alert" style={{ color: tokens.foreground }}>{message}</Text> : null}
    </View>
  );
}
