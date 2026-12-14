import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Linking, Platform, Pressable, Share, Text, View } from "react-native";
import { useIsFocused, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getSong, useSearchSongs } from "@/api/queries/songs";
import { formatArtists, formatDuration } from "@/domain/format";
import type { Song } from "@/domain/song";
import { toSongKey } from "@/domain/ids";
import { getStoredSong } from "@/downloads/manager";
import { getMixedStatus } from "@/downloads/status";
import { isOffline } from "@/downloads/offlineLibrary";
import { beginCollectionPlay } from "@/features/playlist/completePlaylist";
import { Chip } from "@/features/player/sheetControls";
import { useContentBottomPadding } from "@/features/shell/metrics";
import { getPlayerEngine } from "@/player/register";
import { usePlayerStore } from "@/player/store";
import { getPlaybackView, usePlaybackView } from "@/remote/mirror";
import { useTheme } from "@/theme/provider";
import { ArtworkImage } from "@/ui";
import { useGutter } from "@/ui/page";
import { useMomentCopy } from "./copy";
import { MomentEditor } from "./Editor";
import {
  isLibrarySong, matchCandidate, momentKey, playableRange, readPassage, sameRecording, shareUrl,
  type Interval, type Moment, type Passage,
} from "./model";
import { playInterval, useCanMark, useMomentOwner } from "./playback";
import { updateMoment, useMoments } from "./store";

function Card({ passage, songId, saved }: { passage: Passage; songId: Song["id"]; saved?: Moment }) {
  const { tokens } = useTheme();
  const copy = useMomentCopy();
  const owner = useMomentOwner();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [remove, setRemove] = useState(false);
  const [confirm, setConfirm] = useState<{ song: Song; loop: boolean; range: Interval } | null>(null);
  const focused = useIsFocused();
  const active = useRef(false);
  useEffect(() => {
    active.current = focused;
    return () => { active.current = false; };
  }, [focused]);
  const looping = usePlayerStore((s) => s.currentSong?.id === songId && s.abLoopA === passage.start &&
    passage.end !== null && s.abLoopB === passage.end);

  const play = async (loop: boolean) => {
    if (!owner || busy) return;
    const valid = beginCollectionPlay();
    const view = getPlaybackView();
    setBusy(true);
    setNote("");
    setRemove(false);
    setConfirm(null);
    try {
      // Always re-resolve through the recipient's own account. A link never
      // supplies a playable id, URL, or permissions.
      const key = toSongKey(songId);
      const song = isOffline()
        ? getMixedStatus(key) === "done" ? getStoredSong(key)?.song : undefined
        : await getSong(songId);
      if (!valid() || !active.current || view.queue !== getPlaybackView().queue) return;
      if (!song || song.id !== songId || !isLibrarySong(song, owner)) return setNote(copy.missing);
      const range = playableRange(passage, song.duration, loop);
      if (!range) return setNote(copy.shorter);
      if (!sameRecording(passage, song)) return setConfirm({ song, range, loop });
      if (!playInterval(song, range, loop)) setNote(copy.local);
    } catch {
      setNote(copy.unavailable);
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    const message = copy.shared + " " + formatDuration(passage.start) + " · " + passage.title +
      "\n" + shareUrl(passage);
    try {
      if (Platform.OS === "web" && !navigator.share) {
        await navigator.clipboard.writeText(message);
        setNote(copy.copied);
      } else if (Platform.OS === "web") await navigator.share({ text: message });
      else await Share.share({ message });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setNote(copy.shareFailed);
    }
  };
  return (
    <View style={{ paddingVertical: 14, gap: 10, borderBottomWidth: 1, borderColor: tokens.border }}>
      {saved ? (
        <Pressable onPress={() => void play(false)} accessibilityRole="button" accessibilityHint={copy.play}
          style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, opacity: pressed ? 0.6 : 1 })}>
          <ArtworkImage size={56} nodeId={saved.artwork} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text numberOfLines={1} style={{ color: tokens.foreground, fontWeight: "700", fontSize: 17 }}>{saved.title}</Text>
            <Text numberOfLines={1} style={{ color: tokens.mutedForeground }}>{saved.artist}</Text>
          </View>
          <Text style={{ color: tokens.foreground, fontVariant: ["tabular-nums"] }}>
            {formatDuration(saved.start)}{saved.end !== null ? " – " + formatDuration(saved.end) : ""}
          </Text>
        </Pressable>
      ) : null}
      {confirm ? (
        <View style={{ gap: 6 }}>
          <Text style={{ color: tokens.foreground }}>{copy.changed}</Text>
          <Text style={{ color: tokens.mutedForeground }}>
            {[confirm.song.title, formatArtists(confirm.song), confirm.song.album, formatDuration(confirm.song.duration)].filter(Boolean).join(" · ")}
          </Text>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {busy ? <ActivityIndicator /> : remove || confirm ? (
          <>
            <Chip label={copy.confirm} selected onPress={() => {
              if (confirm && !playInterval(confirm.song, confirm.range, confirm.loop)) setNote(copy.local);
              if (remove && saved && owner && !updateMoment(owner, saved, true)) setNote(copy.failed);
              setRemove(false);
              setConfirm(null);
            }} />
            <Chip label={copy.cancel} selected={false} onPress={() => { setConfirm(null); setRemove(false); }} />
          </>
        ) : (
          <>
            {looping ? <Chip label={copy.resume} selected onPress={() => getPlayerEngine().clearAbLoop()} /> :
              <Chip label={copy.play} selected={false} onPress={() => void play(false)} />}
            {passage.end !== null && !looping ? <Chip label={copy.loop} selected={false} onPress={() => void play(true)} /> : null}
            {saved ? <>
              <Chip label={copy.share} selected={false} onPress={() => void share()} />
              <Chip label={copy.remove} selected={false} onPress={() => setRemove(true)} />
            </> : null}
          </>
        )}
      </View>
      {note ? <Text accessibilityLiveRegion="polite" style={{ color: tokens.foreground }}>{note}</Text> : null}
    </View>
  );
}

function Recipient({ passage }: { passage: Passage }) {
  const copy = useMomentCopy();
  const { tokens } = useTheme();
  const owner = useMomentOwner();
  const [openFailed, setOpenFailed] = useState(false);
  const matches = useSearchSongs(passage.title, !!owner);
  const candidates = (matches.data ?? []).filter((s) => isLibrarySong(s, owner) && matchCandidate(passage, s));
  const exact = candidates.find((s) => sameRecording(passage, s));
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: tokens.foreground, fontWeight: "700", fontSize: 20 }}>{copy.shared} {formatDuration(passage.start)}</Text>
      <Text style={{ color: tokens.foreground }}>{passage.title} · {passage.artist}</Text>
      <Text style={{ color: tokens.mutedForeground }}>{copy.sharedHint}</Text>
      {Platform.OS === "web" ? <View style={{ flexDirection: "row" }}>
        <Chip label={copy.open} selected={false} onPress={() => {
          void Linking.openURL(shareUrl(passage, true)).catch(() => setOpenFailed(true));
        }} />
      </View> : null}
      {openFailed ? <Text style={{ color: tokens.mutedForeground }}>{copy.unavailable}</Text> : null}
      {matches.isLoading ? <ActivityIndicator /> : null}
      {matches.isError ? <Chip label={copy.retry} selected={false} onPress={() => void matches.refetch()} /> : null}
      {!candidates.length && matches.isSuccess ? <Text style={{ color: tokens.mutedForeground }}>{copy.missing}</Text> : null}
      {(exact ? [exact] : candidates).map((song) => (
        <View key={song.id}>
          <Text style={{ color: tokens.foreground, fontWeight: "600" }}>
            {[song.title, formatArtists(song), song.album, formatDuration(song.duration)].filter(Boolean).join(" · ")}
          </Text>
          <Card passage={passage} songId={song.id} />
        </View>
      ))}
      {!exact && matches.hasNextPage ? <Chip label={copy.more} selected={false} disabled={matches.isFetchingNextPage}
        onPress={() => void matches.fetchNextPage()} /> : null}
    </View>
  );
}

function Current() {
  const canMark = useCanMark();
  const song = usePlaybackView((v) => v.song);
  const copy = useMomentCopy();
  const [editing, setEditing] = useState(false);
  if (!canMark || !song) return null;
  return (
    <View style={{ gap: 12, alignItems: "stretch" }}>
      <View style={{ flexDirection: "row" }}>
        <Chip label={editing ? copy.cancel : copy.now} selected={editing} onPress={() => setEditing(!editing)} />
      </View>
      {editing ? <MomentEditor inline key={song.id} song={song} /> : null}
    </View>
  );
}

export default function Moments() {
  const copy = useMomentCopy();
  const { tokens } = useTheme();
  const gutter = useGutter();
  const top = useSafeAreaInsets().top;
  const bottom = useContentBottomPadding();
  const { passage } = useLocalSearchParams<{ passage?: string }>();
  const incoming = readPassage(passage);
  const moments = useMoments();
  const owner = useMomentOwner();
  return (
    <View style={{ flex: 1, paddingTop: top + 8 }}>
      <Text accessibilityRole="header" style={{ color: tokens.foreground, marginLeft: 60, fontWeight: "700", fontSize: 24, lineHeight: 44 }}>
        {copy.title}
      </Text>
      <FlatList key={owner ?? ""} data={moments} keyExtractor={momentKey}
        contentContainerStyle={{ paddingTop: 12, paddingHorizontal: gutter, paddingBottom: bottom + 12 }}
        ListHeaderComponent={<View style={{ gap: 16 }}>
          {incoming ? <Recipient key={passage} passage={incoming} /> :
            passage !== undefined ? <Text style={{ color: tokens.foreground }}>{copy.invalid}</Text> : null}
          <Current />
          <Text style={{ color: tokens.mutedForeground }}>{copy.device}</Text>
        </View>}
        ListEmptyComponent={<Text style={{ color: tokens.foreground, marginTop: 18 }}>{copy.empty}</Text>}
        renderItem={({ item }) => <Card saved={item} passage={item} songId={item.songId} />} />
    </View>
  );
}
