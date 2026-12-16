import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { getSeparationService } from "@/contracts/separation";
import type { LrcLine } from "@/domain/lyrics";
import type { Song } from "@/domain/song";
import { useDownloadSettings } from "@/downloads/settings";
import { useMomentCopy } from "@/features/moments/copy";
import { lineRange, rehearsalVoice } from "@/features/moments/model";
import { useCanMark } from "@/features/moments/playback";
import { JobStatus } from "@/features/player/separationSection";
import { Chip } from "@/features/player/sheetControls";
import { usePlayerSurfaceLive } from "@/features/player/sheet/liveSurface";
import { useIsOffline } from "@/features/shell/OfflineBanner";
import { useT } from "@/i18n";
import { getPlayerEngine } from "@/player/register";
import { stemModeResidentLocally } from "@/player/sources";
import { playerStore, usePlayerStore } from "@/player/store";
import { getPlaybackView, usePlaybackView } from "@/remote/mirror";
import { getTransport } from "@/contracts/transport";
import { useTheme } from "@/theme/provider";

type Run = { first: number; last: number; start: number; end: number };

function Preparation({ song }: { song: Song }) {
  const copy = useMomentCopy();
  const t = useT();
  const { tokens } = useTheme();
  const service = getSeparationService();
  const status = service.useSeparationStatus(song.id);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = status.phase === "pending" || status.phase === "processing";
  return (
    <View style={{ gap: 4 }}>
      {failed ? <Text accessibilityRole="alert" style={{ color: tokens.foreground }}>{t("native.player.separationFailed")}</Text> : null}
      <JobStatus status={status} />
      <View style={{ flexDirection: "row" }}>
        <Chip label={busy ? t("native.player.separationCancel") : copy.separate}
          selected={false} disabled={pending}
          onPress={() => {
            setPending(true);
            setFailed(false);
            const action = busy ? service.cancelSeparation(song.id) : service.triggerSeparation(song.id);
            void action.catch(() => setFailed(true)).finally(() => setPending(false));
          }} />
      </View>
    </View>
  );
}

function Rehearse({ song, run }: { song: Song; run: Run }) {
  const { tokens } = useTheme();
  const t = useT();
  const copy = useMomentCopy();
  const offline = useIsOffline();
  const mixer = usePlayerStore((s) => s.stemMixerAvailable);
  const pass = usePlayerStore((s) => s.abLoopPass);
  const phase = usePlayerStore((s) => s.stemPhase);
  const progress = usePlayerStore((s) => s.stemProgress);
  const settings = useDownloadSettings();
  const stems = !!song.vocals_media_id && !!song.instrumental_media_id;
  const instrumental = stems && (!offline || stemModeResidentLocally(song, "instrumental"));
  const blend = instrumental && mixer && settings.includeStems &&
    (!offline || stemModeResidentLocally(song, "vocals"));
  const armed = usePlayerStore((s) =>
    s.currentSong?.id === song.id && s.abLoopA === run.start && s.abLoopB === run.end);
  // Start counting when a usable instrumental becomes available. A long
  // separation job must not skip the quieter intermediate pass.
  const [baseline, setBaseline] = useState(pass);
  if (pass < baseline || (!instrumental && baseline !== pass)) setBaseline(pass);
  const level = rehearsalVoice(pass - baseline, blend, instrumental);

  useEffect(() => {
    const engine = getPlayerEngine();
    const before = playerStore.getState();
    if (getPlaybackView().song?.id !== song.id || getPlaybackView().passive ||
        !engine.setAbLoopRange(run.start, run.end)) return;
    const restore = engine.beginRehearsal();
    getTransport().seek(run.start);
    getTransport().play();
    return () => {
      const current = playerStore.getState();
      if (current.currentSong?.id === song.id && current.abLoopA === run.start && current.abLoopB === run.end) {
        engine.clearAbLoop();
        if (before.abLoopA !== null && before.abLoopB !== null) engine.setAbLoopRange(before.abLoopA, before.abLoopB);
      }
      restore();
    };
  }, [run, song.id]);

  useEffect(() => {
    const current = playerStore.getState();
    if (current.currentSong?.id !== song.id || current.abLoopA !== run.start || current.abLoopB !== run.end) return;
    const engine = getPlayerEngine();
    if (level === 0.5) {
      engine.setVocalVolume(0.5, false);
      engine.setInstrumentalVolume(1, false);
      engine.setPlaybackMode("custom", false);
    } else engine.setPlaybackMode(level === 0 ? "instrumental" : "original", false);
  }, [level, run, song.id]);

  if (!armed) return <Text accessibilityRole="alert" style={{ color: tokens.foreground }}>{copy.unavailable}</Text>;
  const actual = level === 0.5 && phase !== "active" ? 1 : level;
  return (
    <View style={{ paddingHorizontal: 16, gap: 5 }}>
      <Text accessibilityLiveRegion="polite" style={{ color: tokens.foreground, fontWeight: "600" }}>
        {offline && !instrumental ? copy.offline : copy.voice + " · " + (100 * actual) + "%"}
      </Text>
      {!stems && !offline ? <Preparation song={song} /> : null}
      {level === 0.5 && phase === "fetching" ? (
        <Text style={{ color: tokens.mutedForeground }}>{t("native.player.blendDownloading", { percent: Math.round(progress * 100) })}</Text>
      ) : null}
    </View>
  );
}

export function useRehearsal(lines: LrcLine[], focused: boolean) {
  const copy = useMomentCopy();
  const { tokens } = useTheme();
  const song = usePlaybackView((v) => v.song);
  const canMark = useCanMark();
  const live = usePlayerSurfaceLive();
  const enabled = focused && live && !!song && canMark && lines.length > 0;
  const [first, setFirst] = useState<number | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [invalid, setInvalid] = useState(false);
  const reset = () => { setFirst(null); setRun(null); setInvalid(false); };
  // Invalidate the selection before children mount. An effect would arm
  // the previous interval on the next song for one render.
  const [source, setSource] = useState({ lines, songId: song?.id, enabled });
  if (source.lines !== lines || source.songId !== song?.id || source.enabled !== enabled) {
    setSource({ lines, songId: song?.id, enabled });
    reset();
  }

  const selecting = enabled && first !== null && !run;
  const pick = (index: number) => {
    if (first === null || !song) return;
    if (first < 0) { setFirst(index); return; }
    const interval = lineRange(lines, first, index, getPlaybackView().duration || song.duration);
    setInvalid(!interval);
    if (interval) setRun({ ...interval, first: Math.min(first, index), last: Math.max(first, index) });
  };
  return {
    running: enabled && run !== null,
    selecting,
    pick,
    selected: (index: number) => enabled && (run ? index >= run.first && index <= run.last : index === first),
    button: enabled ? (
      <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Chip selected={first !== null} label={run ? copy.stop : selecting ? copy.cancel : copy.practice}
          onPress={() => first === null ? setFirst(-1) : reset()} />
        {selecting ? <Text accessibilityLiveRegion="polite" style={{ flex: 1, fontSize: 13, color: tokens.foreground }}>
          {invalid ? copy.short : first === -1 ? copy.first : copy.last}
        </Text> : null}
      </View>
    ) : null,
    status: enabled && run && song ? <Rehearse song={song} run={run} /> : null,
  };
}
