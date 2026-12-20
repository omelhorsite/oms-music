/**
 * Detalhes de uma música: título, artistas, álbum, ano, faixa e capa, num
 * formulário em linha. Guardar é um PATCH /songs/:id; o aviso traz um
 * "Desfazer" que repõe os valores de antes. Mostra também o que falta nos
 * metadados, o ficheiro e as músicas parecidas (duplicados).
 */
import React, { useMemo, useState } from "react";
import { Image, Pressable, Text, TextInput, View } from "react-native";
import { useUpdateSong } from "@/api/queries/songs";
import { songArtworkSource } from "@/domain/artwork";
import { formatArtists, formatDuration } from "@/domain/format";
import type { Song } from "@/domain/song";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/theme/provider";
import { RADIUS } from "@/theme/tokens";
import { ArtworkImage } from "@/ui";
import { IMAGE_PICKER_AVAILABLE, pickImage, type PickedImage } from "../pickers";
import { ArtistChips } from "../SongEditDialog";
import { artistParamsFromChips, chipsFromSong, type ArtistChip } from "../songsFilters";
import { useApiErrorMessage } from "../ui";
import type { SongRowModel } from "./model";
import { useTm } from "./Pipeline";
import { Btn, SectionTitle, StatusChip, type ToastState } from "./ui";

const intOrNull = (raw: string): number | null => {
  const n = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(n) ? n : null;
};

const Field = ({
  label,
  value,
  onChange,
  numeric = false,
  flex = 1,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  numeric?: boolean;
  flex?: number;
}) => {
  const { tokens } = useTheme();
  return (
    <View style={{ flex, gap: 4, minWidth: numeric ? 70 : 160 }}>
      <Text style={{ color: tokens.mutedForeground, fontSize: 12, fontWeight: "600" }}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType={numeric ? "number-pad" : "default"}
        autoCorrect={false}
        style={{
          height: 36,
          borderWidth: 1,
          borderColor: tokens.input,
          borderRadius: RADIUS,
          paddingHorizontal: 10,
          color: tokens.foreground,
          fontSize: 14,
          backgroundColor: tokens.background,
        }}
      />
    </View>
  );
};

export const Details = ({
  row,
  allRows,
  onOpen,
  notify,
}: {
  row: SongRowModel;
  allRows: readonly SongRowModel[];
  onOpen: (song: Song) => void;
  notify: (toast: Omit<ToastState, "id">) => void;
}) => {
  const tm = useTm();
  const { tokens, ink } = useTheme();
  const errorMessage = useApiErrorMessage();
  const update = useUpdateSong();
  const song = row.song;
  const initial = useMemo(
    () => ({
      title: song.title ?? "",
      album: song.album ?? "",
      year: song.year != null ? String(song.year) : "",
      position: song.position ? String(song.position) : "",
      chips: chipsFromSong(song),
    }),
    [song],
  );
  const [title, setTitle] = useState(initial.title);
  const [album, setAlbum] = useState(initial.album);
  const [year, setYear] = useState(initial.year);
  const [position, setPosition] = useState(initial.position);
  const [chips, setChips] = useState<ArtistChip[]>(initial.chips);
  const [artwork, setArtwork] = useState<PickedImage | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty =
    title !== initial.title ||
    album !== initial.album ||
    year !== initial.year ||
    position !== initial.position ||
    JSON.stringify(chips) !== JSON.stringify(initial.chips) ||
    artwork != null;

  const save = async () => {
    if (!title.trim()) return;
    setSaving(true);
    setError(null);
    const before = {
      title: initial.title,
      album: initial.album.trim() || null,
      year: intOrNull(initial.year),
      position: intOrNull(initial.position),
      ...artistParamsFromChips(initial.chips),
    };
    try {
      await update.mutateAsync({
        id: song.id,
        patch: {
          title: title.trim(),
          album: album.trim() || null,
          year: intOrNull(year),
          position: intOrNull(position),
          ...artistParamsFromChips(chips),
        },
      });
      if (artwork) await update.mutateAsync({ id: song.id, patch: {}, artwork });
      haptics.success();
      notify({
        text: tm("details.saved"),
        tone: "ok",
        action: {
          label: tm("editor.undo"),
          run: () => void update.mutateAsync({ id: song.id, patch: before }).catch((e) => notify({ text: errorMessage(e), tone: "bad" })),
        },
      });
      setArtwork(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const twins = useMemo(() => {
    if (row.duplicates < 2) return [];
    const key = (s: Song) => `${s.title.toLowerCase().trim()}|${formatArtists(s).toLowerCase()}`;
    const mine = key(song);
    const words = song.title.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
    return allRows
      .filter((r) => r.song.id !== song.id && r.duplicates > 1)
      .filter((r) => key(r.song) === mine || words.every((w) => r.song.title.toLowerCase().includes(w)))
      .filter((r) => formatArtists(r.song).toLowerCase() === formatArtists(song).toLowerCase())
      .slice(0, 8);
  }, [row.duplicates, allRows, song]);

  const art = useMemo(() => songArtworkSource(song), [song]);

  return (
    <View style={{ gap: 16, paddingVertical: 12 }}>
      {row.issues.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {row.issues.map((issue) => (
            <StatusChip key={issue} tone="warn" label={tm(`issue.${issue}`)} />
          ))}
        </View>
      ) : null}

      <View style={{ flexDirection: "row", gap: 16, flexWrap: "wrap" }}>
        <Pressable
          disabled={!IMAGE_PICKER_AVAILABLE}
          onPress={async () => {
            const picked = await pickImage();
            if (picked && picked.type.startsWith("image/")) setArtwork(picked);
          }}
          accessibilityRole="button"
          style={{ gap: 6, alignItems: "center" }}
        >
          {artwork ? (
            <Image source={{ uri: artwork.uri }} style={{ width: 112, height: 112, borderRadius: RADIUS }} />
          ) : (
            <ArtworkImage source={art} songId={song.id} size={112} />
          )}
          {IMAGE_PICKER_AVAILABLE ? <Text style={{ color: tokens.mutedForeground, fontSize: 12 }}>{tm("details.more")}</Text> : null}
        </Pressable>
        <View style={{ flex: 1, minWidth: 220, gap: 10 }}>
          <Field label={tm("details.title")} value={title} onChange={setTitle} />
          <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
            <Field label={tm("details.album")} value={album} onChange={setAlbum} flex={3} />
            <Field label={tm("details.year")} value={year} onChange={setYear} numeric flex={1} />
            <Field label={tm("details.track")} value={position} onChange={setPosition} numeric flex={1} />
          </View>
        </View>
      </View>

      <View style={{ gap: 6 }}>
        <SectionTitle>{tm("details.artists")}</SectionTitle>
        <ArtistChips chips={chips} onChange={setChips} />
      </View>

      {error ? <Text style={{ color: ink.destructive, fontSize: 13 }}>{error}</Text> : null}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Btn variant={dirty ? "primary" : "subtle"} icon="check" label={tm("details.save")} onPress={() => void save()} busy={saving} disabled={!dirty || !title.trim()} />
        {dirty ? <Btn label={tm("editor.discard")} onPress={() => {
          setTitle(initial.title);
          setAlbum(initial.album);
          setYear(initial.year);
          setPosition(initial.position);
          setChips(initial.chips);
          setArtwork(null);
        }} /> : null}
      </View>

      <View style={{ gap: 4 }}>
        <SectionTitle>{tm("details.file")}</SectionTitle>
        <Text style={{ color: tokens.mutedForeground, fontSize: 12, lineHeight: 18 }}>
          {[
            song.original_filename,
            formatDuration(song.duration),
            song.audio_codec?.toUpperCase(),
            song.audio_bitrate_kbps ? `${song.audio_bitrate_kbps} kbps` : null,
            song.audio_sample_rate_hz ? `${(song.audio_sample_rate_hz / 1000).toFixed(1)} kHz` : null,
            song.audio_lossless ? "lossless" : null,
            `#${song.id}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      </View>

      {twins.length > 0 ? (
        <View style={{ gap: 6 }}>
          <SectionTitle>{tm("details.duplicates", { count: twins.length })}</SectionTitle>
          {twins.map((r) => (
            <Pressable
              key={r.song.id}
              onPress={() => onOpen(r.song)}
              style={({ hovered }: { pressed: boolean; hovered?: boolean }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                padding: 6,
                borderRadius: RADIUS,
                backgroundColor: hovered ? tokens.accent : "transparent",
              })}
            >
              <ArtworkImage source={songArtworkSource(r.song)} songId={r.song.id} size={32} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: tokens.foreground, fontSize: 13, fontWeight: "600" }}>{r.song.title}</Text>
                <Text numberOfLines={1} style={{ color: tokens.mutedForeground, fontSize: 12 }}>
                  {[r.song.album, formatDuration(r.song.duration), r.song.audio_codec?.toUpperCase(), `#${r.song.id}`].filter(Boolean).join(" · ")}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
};
