/**
 * O editor da letra de uma música: o texto e o tempo de cada linha contra o
 * que se ouve. Tocar, marcar a linha seleccionada com o tempo de agora
 * ("Marcar", Enter), empurrar ±0,1 s / ±1 s uma linha ou a letra toda,
 * desfazer e refazer localmente, e guardar (o servidor guarda a versão de
 * antes, por isso também se desfaz depois de guardar). Os tempos que se
 * editam são os guardados; o acerto do dono (offset) soma-se só para
 * comparar com o leitor.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { isApiError } from "@/domain/api";
import type { Song } from "@/domain/song";
import { useT } from "@/i18n";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/theme/provider";
import { RADIUS } from "@/theme/tokens";
import { ConfirmDialog, Icon } from "@/ui";
import { useApiErrorMessage } from "../ui";
import {
  clearLyrics,
  manageKeys,
  restoreLyrics,
  saveLyrics,
  useLyricsEdit,
  type LyricsEdit,
  type LyricsVersion,
} from "./api";
import {
  activeIndex,
  formatStamp,
  fromText,
  linesFromLyrics,
  newKey,
  outOfOrder,
  parseStamp,
  sameContent,
  serialize,
  shiftLines,
  stampLine,
  toText,
  type EditLine,
} from "./lrcEdit";
import { useFrame, useSongPlayback } from "./playback";
import { Btn, SectionTitle, StatusChip, type ToastState } from "./ui";

const ROW = 44;
const K = "native.settings.manage";

type Mode = "lines" | "text";

const isTyping = (): boolean => {
  if (typeof document === "undefined") return false;
  const el = document.activeElement as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
};

export const LyricsEditor = ({
  song,
  active,
  wide,
  notify,
}: {
  song: Song;
  /** A aba está à vista: só então o editor escuta o teclado. */
  active: boolean;
  wide: boolean;
  notify: (toast: Omit<ToastState, "id">) => void;
}) => {
  const t = useT();
  const tm = useCallback((key: string, params?: Record<string, string | number>) => t(`${K}.${key}`, params), [t]);
  const { tokens, ink } = useTheme();
  const errorMessage = useApiErrorMessage();
  const qc = useQueryClient();
  const query = useLyricsEdit(song.id);
  const data = query.data;
  const playback = useSongPlayback(song);

  const [base, setBase] = useState<EditLine[]>([]);
  const [lines, setLines] = useState<EditLine[]>([]);
  const [undo, setUndo] = useState<EditLine[][]>([]);
  const [redo, setRedo] = useState<EditLine[][]>([]);
  const [selected, setSelected] = useState(0);
  const [mode, setMode] = useState<Mode>("lines");
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [follow, setFollow] = useState(true);
  const revision = useRef<string>("");
  const scroll = useRef<ScrollView>(null);

  const load = useCallback((edit: LyricsEdit) => {
    const next = linesFromLyrics(edit.synced, edit.plain);
    revision.current = edit.revision;
    setBase(next);
    setLines(next);
    setUndo([]);
    setRedo([]);
    setSelected((s) => Math.min(s, Math.max(0, next.length - 1)));
    setDraft(toText(next));
    setError(null);
  }, []);

  // A versão do servidor entra quando chega, ou quando muda lá (um
  // reprocessamento acabou) e não há nada por guardar aqui.
  const loadedRevision = useRef<string | null>(null);
  const dirty = !sameContent(lines, base);
  useEffect(() => {
    if (!data) return;
    if (loadedRevision.current === data.revision) return;
    if (loadedRevision.current !== null && dirty) return;
    loadedRevision.current = data.revision;
    load(data);
  }, [data, dirty, load]);

  const offset = (data?.offset_ms ?? 0) / 1000;
  const position = useFrame(playback.now, playback.playing && active);
  const playingIndex = playback.current ? activeIndex(lines, position - offset) : -1;

  const lowTimes = useMemo(() => {
    const set = new Set<string>();
    for (const row of data?.words ?? []) if (row.low) set.add(row.t.toFixed(1));
    return set;
  }, [data?.words]);
  const disorder = useMemo(() => outOfOrder(lines), [lines]);
  const serialized = useMemo(() => serialize(lines), [lines]);

  const change = useCallback(
    (next: EditLine[] | ((prev: EditLine[]) => EditLine[])) => {
      setLines((prev) => {
        const value = typeof next === "function" ? next(prev) : next;
        if (value === prev) return prev;
        setUndo((u) => [...u.slice(-99), prev]);
        setRedo([]);
        return value;
      });
    },
    [],
  );

  const doUndo = useCallback(() => {
    setUndo((u) => {
      if (u.length === 0) return u;
      const prev = u[u.length - 1];
      setLines((cur) => {
        setRedo((r) => [...r, cur]);
        return prev;
      });
      return u.slice(0, -1);
    });
  }, []);
  const doRedo = useCallback(() => {
    setRedo((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1];
      setLines((cur) => {
        setUndo((u) => [...u, cur]);
        return next;
      });
      return r.slice(0, -1);
    });
  }, []);

  const scrollTo = useCallback((index: number) => {
    scroll.current?.scrollTo({ y: Math.max(0, index * ROW - ROW * 3), animated: true });
  }, []);

  const select = useCallback(
    (index: number) => {
      const i = Math.max(0, Math.min(lines.length - 1, index));
      setSelected(i);
      scrollTo(i);
    },
    [lines.length, scrollTo],
  );

  // A seguir a voz: enquanto toca, a lista acompanha a linha que se ouve.
  useEffect(() => {
    if (follow && playback.playing && playingIndex >= 0 && mode === "lines") scrollTo(playingIndex);
  }, [follow, playback.playing, playingIndex, mode, scrollTo]);

  const stamp = useCallback(() => {
    if (lines.length === 0) return;
    const at = playback.current ? playback.now() - offset : null;
    if (at == null) {
      notify({ text: tm("editor.otherSong"), tone: "warn" });
      return;
    }
    haptics.select();
    change((prev) => stampLine(prev, selected, at));
    setSelected((s) => Math.min(lines.length - 1, s + 1));
    scrollTo(Math.min(lines.length - 1, selected + 1));
  }, [lines.length, playback, offset, change, selected, notify, tm, scrollTo]);

  const nudge = useCallback(
    (delta: number, all: boolean) => {
      const key = lines[selected]?.key;
      if (!all && (!key || lines[selected].time == null)) return;
      change((prev) => shiftLines(prev, delta, all ? undefined : new Set([key as string])));
    },
    [lines, selected, change],
  );

  const playFromLine = useCallback(
    (index: number) => {
      const time = lines[index]?.time;
      playback.playFrom(Math.max(0, (time ?? 0) + offset - 0.6));
    },
    [lines, playback, offset],
  );

  const restoreRef = useRef<(version: string, rev?: string) => Promise<void>>(async () => {});
  const restore = useCallback(
    async (version: string, rev?: string) => {
      try {
        const next = await restoreLyrics(song.id, version, rev ?? revision.current);
        qc.setQueryData(manageKeys.lyrics(song.id), next);
        loadedRevision.current = next.revision;
        load(next);
        void qc.invalidateQueries({ queryKey: manageKeys.index });
        void qc.invalidateQueries({ queryKey: ["lyrics"] });
        notify({
          text: tm("editor.restored"),
          tone: "ok",
          action: {
            label: tm("editor.undo"),
            run: () => {
              const last = next.history[next.history.length - 1];
              if (last) void restoreRef.current(last.version, next.revision);
            },
          },
        });
      } catch (e) {
        if (isApiError(e) && e.status === 409) {
          loadedRevision.current = null;
          void query.refetch();
          notify({ text: tm("editor.conflict"), tone: "warn" });
        } else notify({ text: errorMessage(e), tone: "bad" });
      }
    },
    [song.id, qc, load, notify, tm, errorMessage, query],
  );

  useEffect(() => {
    restoreRef.current = restore;
  }, [restore]);

  const save = useCallback(async () => {
    if (saving) return;
    const out = mode === "text" ? serialize(fromText(draft, lines)) : serialized;
    if (out.synced && out.missing > 0) {
      setError(tm("editor.missing", { count: out.missing }));
      return;
    }
    if (!out.synced && !out.plain) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await saveLyrics(song.id, { synced: out.synced, plain: out.plain, revision: revision.current });
      qc.setQueryData(manageKeys.lyrics(song.id), saved);
      loadedRevision.current = saved.revision;
      load(saved);
      void qc.invalidateQueries({ queryKey: manageKeys.index });
      void qc.invalidateQueries({ queryKey: ["lyrics"] });
      haptics.success();
      const last = saved.history[saved.history.length - 1];
      notify({
        text: tm("editor.saved"),
        tone: "ok",
        action: last
          ? {
              label: tm("editor.undo"),
              run: () => void restore(last.version, saved.revision),
            }
          : undefined,
      });
    } catch (e) {
      haptics.error();
      if (isApiError(e) && e.status === 409) {
        notify({ text: tm("editor.conflict"), tone: "warn" });
        loadedRevision.current = null;
        void query.refetch();
      } else setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saving, mode, draft, lines, serialized, song.id, qc, load, notify, tm, errorMessage, query]);

  const remove = useCallback(async () => {
    setConfirmDelete(false);
    try {
      const next = await clearLyrics(song.id, revision.current);
      qc.setQueryData(manageKeys.lyrics(song.id), next);
      loadedRevision.current = next.revision;
      load(next);
      void qc.invalidateQueries({ queryKey: manageKeys.index });
      void qc.invalidateQueries({ queryKey: ["lyrics"] });
      const last = next.history[next.history.length - 1];
      notify({
        text: tm("editor.cleared"),
        tone: "ok",
        action: last ? { label: tm("editor.undo"), run: () => void restore(last.version, next.revision) } : undefined,
      });
    } catch (e) {
      notify({ text: errorMessage(e), tone: "bad" });
    }
  }, [song.id, qc, load, notify, tm, errorMessage, restore]);

  const bakeOffset = useCallback(async () => {
    if (!data || offset === 0) return;
    const shifted = shiftLines(lines, offset);
    const out = serialize(shifted);
    if (!out.synced) return;
    setSaving(true);
    try {
      const saved = await saveLyrics(song.id, { synced: out.synced, plain: out.plain, revision: revision.current, offset_ms: 0 });
      qc.setQueryData(manageKeys.lyrics(song.id), saved);
      loadedRevision.current = saved.revision;
      load(saved);
      void qc.invalidateQueries({ queryKey: manageKeys.index });
      notify({ text: tm("editor.saved"), tone: "ok" });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }, [data, offset, lines, song.id, qc, load, notify, tm, errorMessage]);

  // Teclado (web): só com a aba à vista e fora das caixas de texto (a não
  // ser ⌘S, que guarda mesmo a escrever).
  useEffect(() => {
    if (Platform.OS !== "web" || !active || typeof window === "undefined") return;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && (e.key === "s" || e.key === "S")) {
        e.preventDefault();
        void save();
        return;
      }
      if (isTyping() || mode !== "lines") return;
      if (mod && (e.key === "z" || e.key === "Z")) {
        e.preventDefault();
        if (e.shiftKey) doRedo();
        else doUndo();
        return;
      }
      if (mod || e.altKey) return;
      const step = e.shiftKey ? 1 : 0.1;
      switch (e.key) {
        case "ArrowDown":
          select(selected + 1);
          break;
        case "ArrowUp":
          select(selected - 1);
          break;
        case "Enter":
        case "t":
        case "T":
          stamp();
          break;
        case "[":
        case "{":
          nudge(-step, false);
          break;
        case "]":
        case "}":
          nudge(step, false);
          break;
        case "p":
        case "P":
          playFromLine(selected);
          break;
        case "Backspace":
        case "Delete":
          change((prev) => prev.map((l, i) => (i === selected ? { ...l, time: null } : l)));
          break;
        default:
          return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active, mode, selected, select, stamp, nudge, playFromLine, save, doUndo, doRedo, change]);

  const setMode2 = (next: Mode) => {
    if (next === mode) return;
    if (next === "text") setDraft(toText(lines));
    else change(fromText(draft, lines));
    setMode(next);
  };

  if (query.isLoading || !data) {
    return (
      <View style={{ padding: 20 }}>
        <Text style={{ color: tokens.mutedForeground }}>…</Text>
      </View>
    );
  }

  const textDirty = mode === "text" && draft !== toText(base);
  const anyDirty = dirty || textDirty;
  const versions: LyricsVersion[] = [
    ...(data.original_synced ? [{ version: "original", reason: "original", synced: data.original_synced }] : []),
    ...data.history.slice().reverse(),
    ...data.rejected.slice().reverse().map((v) => ({ ...v, reason: "rejectedVersion" })),
  ];

  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      {/* Barra: tocar, posição, modo, desfazer, guardar */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, paddingVertical: 10 }}>
        <Btn
          variant="primary"
          icon={playback.playing ? "pause" : "play"}
          label={playback.playing ? tm("editor.pause") : tm("editor.play")}
          onPress={playback.toggle}
          hint="Espaço"
          small={!wide}
        />
        <Text style={{ color: tokens.foreground, fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"], minWidth: 74 }}>
          {playback.current ? formatStamp(position) : "--:--.--"}
        </Text>
        {offset !== 0 ? (
          <Pressable onPress={() => void bakeOffset()} accessibilityRole="button">
            <StatusChip tone="warn" compact label={tm("editor.offset", { value: `${offset > 0 ? "+" : ""}${offset.toFixed(2)} s` })} title={tm("editor.bakeOffset")} />
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: "row", borderWidth: 1, borderColor: tokens.border, borderRadius: RADIUS, overflow: "hidden" }}>
          {(["lines", "text"] as Mode[]).map((m) => (
            <Pressable
              key={m}
              onPress={() => setMode2(m)}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === m }}
              style={{ paddingHorizontal: 10, height: 28, justifyContent: "center", backgroundColor: mode === m ? tokens.secondary : "transparent" }}
            >
              <Text style={{ color: tokens.foreground, fontSize: 12, fontWeight: "600" }}>
                {m === "lines" ? tm("editor.modeLines") : tm("editor.modeText")}
              </Text>
            </Pressable>
          ))}
        </View>
        <Btn small icon="undo" onPress={doUndo} disabled={undo.length === 0} hint="⌘Z" />
        <Btn small icon="redo" onPress={doRedo} disabled={redo.length === 0} hint="⇧⌘Z" />
        <Btn small icon="history" onPress={() => setVersionsOpen((v) => !v)} label={wide ? tm("editor.versions") : undefined} />
        <Btn
          small
          variant={anyDirty ? "primary" : "subtle"}
          icon="check"
          label={tm("editor.save")}
          onPress={() => void save()}
          busy={saving}
          disabled={!anyDirty}
          hint="⌘S"
        />
      </View>

      {error ? <Text style={{ color: ink.destructive, fontSize: 13, paddingBottom: 6 }}>{error}</Text> : null}
      {mode === "lines" && serialized.synced && serialized.missing > 0 ? (
        <Text style={{ color: tokens.mutedForeground, fontSize: 12, paddingBottom: 6 }}>{tm("editor.missing", { count: serialized.missing })}</Text>
      ) : null}
      {disorder.size > 0 ? <Text style={{ color: ink.destructive, fontSize: 12, paddingBottom: 6 }}>{tm("editor.outOfOrder")}</Text> : null}

      {versionsOpen ? (
        <View style={{ borderWidth: 1, borderColor: tokens.border, borderRadius: RADIUS, padding: 10, marginBottom: 10, gap: 6, backgroundColor: tokens.card }}>
          <SectionTitle right={<Btn small icon="x" onPress={() => setVersionsOpen(false)} />}>{tm("editor.versions")}</SectionTitle>
          {versions.length === 0 ? <Text style={{ color: tokens.mutedForeground, fontSize: 13 }}>{tm("editor.noVersions")}</Text> : null}
          {versions.map((v) => (
            <View key={v.version} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: tokens.foreground, fontSize: 13, fontWeight: "600" }}>
                  {v.version === "original"
                    ? tm("editor.restoreOriginal")
                    : v.reason === "rejectedVersion"
                      ? tm("rejectedVersion")
                      : tm(`reason2.${v.reason ?? "manual"}`)}
                </Text>
                <Text numberOfLines={1} style={{ color: tokens.mutedForeground, fontSize: 12 }}>
                  {[v.at ? new Date(v.at).toLocaleString() : null, (v.synced ?? v.plain ?? "").split("\n").filter(Boolean)[0]?.replace(/\[[^\]]*\]\s?/g, "")]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </View>
              <Btn small label={tm("editor.restore")} onPress={() => void restore(v.version)} />
            </View>
          ))}
        </View>
      ) : null}

      {lines.length === 0 && mode === "lines" ? (
        <View style={{ gap: 12, paddingVertical: 12 }}>
          <Text style={{ color: tokens.mutedForeground, fontSize: 14, lineHeight: 20 }}>{tm("editor.noLyrics")}</Text>
          <Btn icon="pencil" label={tm("editor.modeText")} onPress={() => setMode2("text")} style={{ alignSelf: "flex-start" }} />
        </View>
      ) : mode === "text" ? (
        <TextInput
          value={draft}
          onChangeText={setDraft}
          multiline
          placeholder={tm("editor.placeholder")}
          placeholderTextColor={tokens.mutedForeground}
          autoCorrect={false}
          autoCapitalize="none"
          style={{
            flex: 1,
            minHeight: 320,
            color: tokens.foreground,
            fontSize: 14,
            lineHeight: 22,
            borderWidth: 1,
            borderColor: tokens.border,
            borderRadius: RADIUS,
            padding: 12,
            textAlignVertical: "top",
            fontFamily: Platform.OS === "web" ? "ui-monospace, SFMono-Regular, Menlo, monospace" : undefined,
          }}
        />
      ) : (
        <ScrollView
          ref={scroll}
          style={{ flex: 1, minHeight: 240 }}
          contentContainerStyle={{ paddingBottom: wide ? 24 : 96 }}
          onScrollBeginDrag={() => setFollow(false)}
          onMomentumScrollEnd={() => setFollow(true)}
          keyboardShouldPersistTaps="handled"
        >
          {lines.map((line, index) => (
            <LineRow
              key={line.key}
              line={line}
              index={index}
              selected={index === selected}
              playing={index === playingIndex}
              low={line.time != null && lowTimes.has(line.time.toFixed(1))}
              disordered={disorder.has(line.key)}
              wide={wide}
              onSelect={() => setSelected(index)}
              onPlay={() => playFromLine(index)}
              onStamp={() => {
                setSelected(index);
                const at = playback.current ? playback.now() - offset : null;
                if (at == null) {
                  notify({ text: tm("editor.otherSong"), tone: "warn" });
                  return;
                }
                change((prev) => stampLine(prev, index, at));
              }}
              onTime={(value) => change((prev) => prev.map((l, i) => (i === index ? { ...l, time: value } : l)))}
              onText={(text) => setLines((prev) => prev.map((l, i) => (i === index ? { ...l, text } : l)))}
              onTextCommit={(before) => setUndo((u) => [...u.slice(-99), before])}
              snapshot={() => lines}
              onInsert={() => change((prev) => [...prev.slice(0, index + 1), { key: newKey(), time: null, text: "" }, ...prev.slice(index + 1)])}
              onDelete={() => change((prev) => prev.filter((_, i) => i !== index))}
              tm={tm}
            />
          ))}
        </ScrollView>
      )}

      {/* Rodapé: marcar ao ouvir (grande no telefone), empurrões e dicas */}
      {mode === "lines" && lines.length > 0 ? (
        <View style={{ gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: tokens.border }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <Btn
              variant="primary"
              icon="crosshair"
              label={`${tm("editor.stamp")} · ${index1(selected)}`}
              onPress={stamp}
              hint="Enter"
              style={wide ? undefined : { flexGrow: 1, height: 44 }}
            />
            <View style={{ width: 4 }} />
            <Text style={{ color: tokens.mutedForeground, fontSize: 12 }}>{tm("editor.line")}</Text>
            <Btn small label="−1 s" onPress={() => nudge(-1, false)} hint="⇧[" />
            <Btn small label="−0,1" onPress={() => nudge(-0.1, false)} hint="[" />
            <Btn small label="+0,1" onPress={() => nudge(0.1, false)} hint="]" />
            <Btn small label="+1 s" onPress={() => nudge(1, false)} hint="⇧]" />
            <Text style={{ color: tokens.mutedForeground, fontSize: 12, marginLeft: 6 }}>{tm("editor.all")}</Text>
            <Btn small label="−0,1" onPress={() => nudge(-0.1, true)} />
            <Btn small label="+0,1" onPress={() => nudge(0.1, true)} />
            <View style={{ flex: 1 }} />
            <Btn small variant="danger" icon="trash" label={wide ? tm("editor.deleteLyrics") : undefined} onPress={() => setConfirmDelete(true)} />
          </View>
          {wide && Platform.OS === "web" ? (
            <Text style={{ color: tokens.mutedForeground, fontSize: 11 }}>{tm("editor.keys")}</Text>
          ) : null}
        </View>
      ) : null}

      <ConfirmDialog
        visible={confirmDelete}
        title={tm("editor.deleteTitle")}
        message={tm("editor.deleteBody")}
        confirmLabel={tm("editor.deleteLyrics")}
        destructive
        onConfirm={() => void remove()}
        onCancel={() => setConfirmDelete(false)}
      />
    </View>
  );
};

const index1 = (i: number): string => String(i + 1);

const LineRow = React.memo(
  ({
    line,
    index,
    selected,
    playing,
    low,
    disordered,
    wide,
    onSelect,
    onPlay,
    onStamp,
    onTime,
    onText,
    onTextCommit,
    snapshot,
    onInsert,
    onDelete,
    tm,
  }: {
    line: EditLine;
    index: number;
    selected: boolean;
    playing: boolean;
    low: boolean;
    disordered: boolean;
    wide: boolean;
    onSelect: () => void;
    onPlay: () => void;
    onStamp: () => void;
    onTime: (value: number | null) => void;
    onText: (text: string) => void;
    onTextCommit: (before: EditLine[]) => void;
    snapshot: () => EditLine[];
    onInsert: () => void;
    onDelete: () => void;
    tm: (key: string, params?: Record<string, string | number>) => string;
  }) => {
    const { tokens, ink } = useTheme();
    const [timeDraft, setTimeDraft] = useState<string | null>(null);
    const before = useRef<EditLine[] | null>(null);
    const stampText = line.time != null ? formatStamp(line.time) : "--:--.--";
    return (
      <Pressable
        onPress={onSelect}
        style={({ hovered }: { pressed: boolean; hovered?: boolean }) => ({
          height: ROW,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 6,
          borderRadius: RADIUS,
          borderWidth: 1,
          borderColor: selected ? tokens.ring : "transparent",
          backgroundColor: playing ? tokens.secondary : hovered ? tokens.accent : "transparent",
        })}
      >
        <Text style={{ width: 24, textAlign: "right", color: tokens.mutedForeground, fontSize: 11, fontVariant: ["tabular-nums"] }}>{index + 1}</Text>
        {wide ? (
          <TextInput
            value={timeDraft ?? stampText}
            onFocus={() => {
              onSelect();
              setTimeDraft(line.time != null ? formatStamp(line.time) : "");
            }}
            onChangeText={setTimeDraft}
            onBlur={() => {
              if (timeDraft != null) {
                const parsed = timeDraft.trim() === "" ? null : parseStamp(timeDraft);
                if (parsed !== line.time && (parsed != null || timeDraft.trim() === "")) onTime(parsed);
              }
              setTimeDraft(null);
            }}
            onSubmitEditing={(e) => (e.target as unknown as { blur?: () => void })?.blur?.()}
            accessibilityLabel={tm("editor.time")}
            style={{
              width: 76,
              height: 30,
              paddingHorizontal: 6,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: disordered ? ink.destructive : tokens.border,
              color: line.time == null ? tokens.mutedForeground : tokens.foreground,
              fontSize: 13,
              fontVariant: ["tabular-nums"],
              fontFamily: Platform.OS === "web" ? "ui-monospace, SFMono-Regular, Menlo, monospace" : undefined,
            }}
          />
        ) : (
          <Pressable onPress={onStamp} accessibilityRole="button" accessibilityLabel={tm("editor.stamp")} hitSlop={6}>
            <Text
              style={{
                width: 70,
                color: disordered ? ink.destructive : line.time == null ? tokens.mutedForeground : tokens.foreground,
                fontSize: 13,
                fontVariant: ["tabular-nums"],
              }}
            >
              {stampText}
            </Text>
          </Pressable>
        )}
        <TextInput
          value={line.text}
          onFocus={() => {
            onSelect();
            before.current = snapshot();
          }}
          onChangeText={onText}
          onBlur={() => {
            if (before.current && before.current[index]?.text !== line.text) onTextCommit(before.current);
            before.current = null;
          }}
          accessibilityLabel={tm("editor.text")}
          style={{
            flex: 1,
            minWidth: 0,
            height: 30,
            paddingHorizontal: 6,
            color: tokens.foreground,
            fontSize: 14,
            fontWeight: playing ? "700" : "400",
            borderRadius: 6,
          }}
        />
        {low ? <View accessibilityLabel={tm("editor.lowLine")}><Icon name="alert-circle" size={14} color={ink.destructive} /></View> : null}
        {selected ? (
          <>
            <Btn small icon="play" onPress={onPlay} hint="P" />
            <Btn small icon="crosshair" onPress={onStamp} hint="Enter" />
            {wide ? <Btn small icon="plus" onPress={onInsert} /> : null}
            {wide ? <Btn small icon="x" onPress={onDelete} /> : null}
          </>
        ) : wide ? (
          <Btn small icon="play" onPress={onPlay} variant="subtle" style={{ opacity: 0.55 }} />
        ) : null}
      </Pressable>
    );
  },
);
LineRow.displayName = "LineRow";

