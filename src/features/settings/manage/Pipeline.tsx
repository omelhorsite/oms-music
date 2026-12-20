/**
 * Processamento de uma música: cada passo derivado (letra, tempos, voz
 * separada, traduções, análise) com o estado de agora, a última operação ao
 * vivo (passo, progresso, erro, resultado) e o botão para o pedir outra vez.
 */
import React, { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { LYRICS_TRANSLATION_TARGETS } from "@/domain/lyrics";
import type { Song } from "@/domain/song";
import { getLocale, useT } from "@/i18n";
import { useTheme } from "@/theme/provider";
import { RADIUS } from "@/theme/tokens";
import { Icon, type IconName } from "@/ui";
import { parseServerTime, type Operation, type Stage } from "./api";
import { useReprocess } from "./actions";
import { LyricsOrigin, SearchLyricsAgain } from "./importActions";
import { latestOp, lyricsMarks, type SongRowModel } from "./model";
import { Btn, OpProgress, StatusChip, type Tone, type ToastState } from "./ui";

const K = "native.settings.manage";

export const useTm = () => {
  const t = useT();
  return useCallback((key: string, params?: Record<string, string | number>) => t(`${K}.${key}`, params), [t]);
};

export const relativeTime = (value: string | null | undefined): string | null => {
  const ms = parseServerTime(value);
  if (ms == null) return null;
  const diff = (ms - Date.now()) / 1000;
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat(getLocale(), { numeric: "auto" });
  if (abs < 60) return rtf.format(Math.round(diff), "second");
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  return rtf.format(Math.round(diff / 86400), "day");
};

const STALE_MS = 45 * 60 * 1000;

/** O resumo de uma operação acabada, pelo que o trabalho devolveu. */
const resultText = (op: Operation, tm: ReturnType<typeof useTm>): string | null => {
  const r = op.result ?? {};
  if (op.stage === "translate") return r.translated ? tm("op.translated") : null;
  if (r.rejected) return tm("op.rejected");
  if (r.generated) return tm("op.generated", { count: Number(r.synced_lines ?? 0) });
  if (typeof r.synced_lines === "number") return tm("op.syncedLines", { count: r.synced_lines });
  if (r.applied === true) return tm("op.applied");
  if (r.applied === false) return tm("op.noChange");
  return null;
};

/** O relógio para "há 3 min" e para dar por uma operação parada. */
const useNow = (ms = 15_000): number => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
};

export const OperationLine = ({ op }: { op: Operation }) => {
  const tm = useTm();
  const now = useNow();
  const { tokens, ink } = useTheme();
  const running = op.status === "pending" || op.status === "processing";
  const updated = parseServerTime(op.updated_at ?? op.created_at);
  const stale = running && updated != null && now - updated > STALE_MS;
  const when = relativeTime(op.finished_at ?? op.created_at);
  // "[busy] Os transcritores…" traz o texto; os nomes internos não dizem nada.
  const error = op.error && /^\[\w+\]/.test(op.error) ? op.error.replace(/^\[\w+\]\s*/, "") : op.error ? tm("op.failedGeneric") : null;
  const label = running
    ? [
        // Um trabalho que já começou mas não diz o passo (a análise) está "em curso".
        op.status === "processing" && (!op.step || op.step === "queued") ? tm("op.running") : tm(`step.${op.step ?? "queued"}`),
        op.queue_position ? tm("op.queue", { count: op.queue_position }) : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : op.status === "failed"
      ? tm("op.failed")
      : tm("op.done");
  const detail = running ? (stale ? tm("op.stale") : null) : op.status === "failed" ? error : resultText(op, tm);
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <StatusChip compact tone={running ? "run" : op.status === "failed" ? "bad" : "ok"} label={label} />
        {op.target && op.stage === "translate" ? <Text style={{ color: tokens.mutedForeground, fontSize: 12 }}>{op.target.toUpperCase()}</Text> : null}
        <Text style={{ color: tokens.mutedForeground, fontSize: 12 }}>{when}</Text>
      </View>
      {running ? <OpProgress value={op.stage === "separate" ? null : (op.progress ?? null)} /> : null}
      {detail ? (
        <Text style={{ color: op.status === "failed" ? ink.destructive : tokens.mutedForeground, fontSize: 12, lineHeight: 16 }}>{detail}</Text>
      ) : null}
    </View>
  );
};

const StageCard = ({
  icon,
  title,
  chip,
  lines,
  ops,
  children,
}: {
  icon: IconName;
  title: string;
  chip: { tone: Tone; label: string } | null;
  lines: (string | null | false | undefined)[];
  ops: (Operation | undefined)[];
  children?: React.ReactNode;
}) => {
  const { tokens } = useTheme();
  const shown = ops.filter(Boolean) as Operation[];
  return (
    <View style={{ borderWidth: 1, borderColor: tokens.border, borderRadius: RADIUS + 2, padding: 12, gap: 8, backgroundColor: tokens.card }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon name={icon} size={16} color={tokens.mutedForeground} />
        <Text style={{ flex: 1, color: tokens.foreground, fontSize: 14, fontWeight: "700" }}>{title}</Text>
        {chip ? <StatusChip tone={chip.tone} label={chip.label} /> : null}
      </View>
      {lines.filter(Boolean).map((line, i) => (
        <Text key={i} style={{ color: tokens.mutedForeground, fontSize: 12, lineHeight: 17 }}>
          {line as string}
        </Text>
      ))}
      {shown.map((op) => (
        <OperationLine key={op.id} op={op} />
      ))}
      {children ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-start" }}>{children}</View> : null}
    </View>
  );
};

export const lyricsChip = (row: SongRowModel, tm: ReturnType<typeof useTm>): { tone: Tone; label: string } => {
  switch (row.lyrics) {
    case "none":
      return { tone: "bad", label: tm("lyrics.none") };
    case "plain":
      return { tone: "warn", label: tm("lyrics.plain") };
    case "synced":
      return { tone: (row.status?.lyrics.low_lines ?? 0) > 0 ? "warn" : "ok", label: tm("lyrics.synced") };
    case "words":
      return { tone: (row.status?.lyrics.low_lines ?? 0) > 0 ? "warn" : "ok", label: tm("lyrics.words") };
  }
};

export const stemsChip = (row: SongRowModel, tm: ReturnType<typeof useTm>): { tone: Tone; label: string } => ({
  tone: row.stems === "ready" ? "ok" : row.stems === "running" ? "run" : row.stems === "failed" ? "bad" : "muted",
  label: tm(`stems.${row.stems}`),
});

export const analysisChip = (row: SongRowModel, tm: ReturnType<typeof useTm>): { tone: Tone; label: string } => ({
  tone:
    row.analysis === "ready" ? "ok" : row.analysis === "running" ? "run" : row.analysis === "failed" ? "bad" : row.analysis === "stale" ? "warn" : "muted",
  label: tm(`analysis.${row.analysis}`),
});

export const Pipeline = ({
  row,
  notify,
}: {
  row: SongRowModel;
  song: Song;
  notify: (toast: Omit<ToastState, "id">) => void;
}) => {
  const tm = useTm();
  const { tokens } = useTheme();
  const { run, busy } = useReprocess(notify);
  const [target, setTarget] = useState<string>(() => (row.status?.lyrics.language === "pt" ? "en" : "pt"));
  const l = row.status?.lyrics ?? {};
  const s = row.status?.separation ?? {};
  const a = row.status?.analysis;
  const id = row.song.id;
  const ask = (stage: Stage, t?: string) => void run([id], stage, t);
  const isBusy = (stage: Stage) => busy === `${stage}:${id}`;
  const runningStage = (stage: Stage) => {
    const op = latestOp(row.ops, stage);
    return !!op && (op.status === "pending" || op.status === "processing");
  };
  const marks = lyricsMarks(l.source);

  const lyricsOps = [latestOp(row.ops, "transcribe")];
  const timingOps = [latestOp(row.ops, "sync"), latestOp(row.ops, "refine"), latestOp(row.ops, "align")];
  const sorted = (ops: (Operation | undefined)[]) =>
    ops.filter(Boolean).sort((x, y) => ((y as Operation).created_at ?? "").localeCompare((x as Operation).created_at ?? "")).slice(0, 2);

  return (
    <View style={{ gap: 12, paddingVertical: 12 }}>
      <StageCard
        icon="list-music"
        title={tm("proc.lyrics")}
        chip={lyricsChip(row, tm)}
        lines={[
          l.lines ? tm("proc.lines", { count: l.lines }) : null,
          marks.length > 0 ? marks.map((m) => tm(`marks.${m}`)).join(" · ") : null,
          (l.rejected ?? 0) > 0 ? tm("proc.rejected", { count: l.rejected ?? 0 }) : null,
          row.lyrics === "none" && l.miss_at ? tm("proc.miss") : null,
          (l.history ?? 0) > 0 ? tm("proc.history", { count: l.history ?? 0 }) : null,
        ]}
        ops={lyricsOps}
      >
        <LyricsOrigin source={l.source} />
        <View style={{ width: "100%" }} />
        <Btn icon="sparkles" label={tm("stage.transcribe")} hint={tm("desc.transcribe")} onPress={() => ask("transcribe")} busy={isBusy("transcribe") || runningStage("transcribe")} />
        <SearchLyricsAgain songIds={[id]} notify={notify} />
      </StageCard>

      <StageCard
        icon="clock"
        title={tm("proc.timing")}
        chip={row.lyrics === "none" ? null : row.lyrics === "plain" ? { tone: "warn", label: tm("lyrics.plain") } : { tone: (l.low_lines ?? 0) > 0 ? "warn" : "ok", label: tm(row.lyrics === "words" ? "lyrics.words" : "lyrics.synced") }}
        lines={[
          (l.words ?? 0) > 0 ? tm("proc.words", { count: l.words ?? 0 }) : null,
          (l.low_lines ?? 0) > 0 ? tm("proc.low", { count: l.low_lines ?? 0 }) : null,
          l.refine?.applied ? tm("proc.refined") : l.refine ? tm("proc.checked") : null,
          l.refine?.error_before_ms ? tm("proc.errorBefore", { ms: Math.round(l.refine.error_before_ms) }) : null,
          l.align_error ? tm("proc.alignError", { error: l.align_error }) : null,
        ]}
        ops={sorted(timingOps)}
      >
        {row.lyrics === "plain" ? (
          <Btn variant="primary" icon="clock" label={tm("stage.sync")} hint={tm("desc.sync")} onPress={() => ask("sync")} busy={isBusy("sync") || runningStage("sync")} />
        ) : null}
        {row.lyrics === "synced" || row.lyrics === "words" ? (
          <>
            <Btn icon="mic-vocal" label={tm("stage.refine")} hint={tm("desc.refine")} onPress={() => ask("refine")} busy={isBusy("refine") || runningStage("refine")} />
            <Btn icon="refresh-cw" label={tm("stage.align")} hint={tm("desc.align")} onPress={() => ask("align")} busy={isBusy("align") || runningStage("align")} />
          </>
        ) : null}
      </StageCard>

      <StageCard
        icon="mic-vocal"
        title={tm("proc.voice")}
        chip={stemsChip(row, tm)}
        lines={
          row.stems === "running"
            ? []
            : [
                s.last?.model ? tm("proc.model", { model: s.last.model }) : null,
                s.last?.status === "failed" && s.last.error ? s.last.error : null,
                s.last?.finished_at ? relativeTime(s.last.finished_at) : null,
              ]
        }
        ops={[latestOp(row.ops, "separate")]}
      >
        <Btn
          icon="audio-waveform"
          variant={row.stems === "ready" ? "ghost" : "primary"}
          label={tm("stage.separate")}
          hint={tm("desc.separate")}
          onPress={() => ask("separate")}
          busy={isBusy("separate") || row.stems === "running"}
        />
      </StageCard>

      <StageCard
        icon="languages"
        title={tm("proc.translation")}
        chip={null}
        lines={[
          (l.translations ?? []).length > 0 ? (l.translations ?? []).map((x) => x.toUpperCase()).join(" · ") : tm("proc.noTranslations"),
          l.language ? tm("proc.language", { lang: l.language.toUpperCase() }) : null,
        ]}
        ops={[latestOp(row.ops, "translate")]}
      >
        {row.lyrics !== "none" ? (
          <>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
              {LYRICS_TRANSLATION_TARGETS.filter((x) => x !== l.language).map((x) => (
                <Pressable
                  key={x}
                  onPress={() => setTarget(x)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: target === x }}
                  style={{
                    paddingHorizontal: 8,
                    height: 28,
                    justifyContent: "center",
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: target === x ? tokens.foreground : tokens.border,
                  }}
                >
                  <Text style={{ color: tokens.foreground, fontSize: 12, fontWeight: "600" }}>{x.toUpperCase()}</Text>
                </Pressable>
              ))}
            </View>
            <Btn icon="languages" label={tm("stage.translate")} hint={tm("desc.translate")} onPress={() => ask("translate", target)} busy={isBusy("translate") || runningStage("translate")} />
          </>
        ) : null}
      </StageCard>

      <StageCard
        icon="audio-waveform"
        title={tm("proc.analysis")}
        chip={analysisChip(row, tm)}
        lines={[a ? tm("proc.version", { version: a.version }) : null, a?.error ?? null, a?.at ? relativeTime(a.at) : null]}
        ops={[latestOp(row.ops, "analysis")]}
      >
        <Btn icon="refresh-cw" label={tm("stage.analysis")} hint={tm("desc.analysis")} onPress={() => ask("analysis")} busy={isBusy("analysis") || runningStage("analysis")} />
      </StageCard>
    </View>
  );
};
