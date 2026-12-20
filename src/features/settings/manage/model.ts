/**
 * Lógica pura da gestão das músicas (testada em bun): o estado de cada passo
 * derivado do que o Music diz, os problemas que os filtros procuram, os
 * duplicados e os metadados em falta. Sem React, sem rede.
 *
 * A origem das letras: os nomes de serviços de fora (o que a importação
 * encontrou) só se mostram na web (./importActions.web.ts). Aqui só se
 * descreve o que o próprio Music fez: tempos pela voz, transcrição, edição
 * à mão.
 */
import { formatArtists } from "@/domain/format";
import type { Song } from "@/domain/song";
import type { Operation, SongStatus, Stage } from "./api";

export type LyricsState = "none" | "plain" | "synced" | "words";
export type StemsState = "none" | "ready" | "running" | "failed";
export type AnalysisState = "none" | "ready" | "running" | "failed" | "stale";

export const lyricsState = (status: SongStatus | undefined): LyricsState => {
  const l = status?.lyrics;
  if (!l || (!l.synced && !l.plain)) return "none";
  if (!l.synced) return "plain";
  return (l.words ?? 0) > 0 ? "words" : "synced";
};

export const stemsState = (status: SongStatus | undefined, op?: Operation): StemsState => {
  const s = status?.separation;
  const last = op?.stage === "separate" ? op.status : s?.last?.status;
  if (last === "pending" || last === "processing") return "running";
  if (s?.vocals && s?.instrumental) return "ready";
  if (last === "failed") return "failed";
  return "none";
};

export const analysisState = (status: SongStatus | undefined): AnalysisState => {
  const a = status?.analysis;
  if (!a) return "none";
  if (a.status === "pending") return "running";
  if (a.status === "failed") return "failed";
  return a.current ? "ready" : "stale";
};

/** O que o Music fez à letra, pela ordem em que aconteceu. */
export type LyricsMark = "transcribed" | "voiceSync" | "voiceRefine" | "manual" | "generated";

export const lyricsMarks = (source: string | null | undefined): LyricsMark[] => {
  const s = (source ?? "").toLowerCase();
  const marks: LyricsMark[] = [];
  if (s.startsWith("transcrição") || s.includes("transcrição")) marks.push("transcribed");
  if (s.includes("sync gerada")) marks.push("generated");
  if (s.includes("sync pela voz")) marks.push("voiceSync");
  if (s.includes("acerto pela voz")) marks.push("voiceRefine");
  if (s.includes("editada à mão")) marks.push("manual");
  return marks;
};

// ------------------------------------------------------------- problemas

export type ProblemFilter =
  | "all"
  | "noLyrics"
  | "unsynced"
  | "lowConfidence"
  | "rejected"
  | "noStems"
  | "stemsFailed"
  | "noAnalysis"
  | "duplicates"
  | "metadata"
  | "running"
  | "failedOps";

export const PROBLEM_FILTERS: ProblemFilter[] = [
  "all",
  "noLyrics",
  "unsynced",
  "lowConfidence",
  "rejected",
  "noStems",
  "stemsFailed",
  "noAnalysis",
  "duplicates",
  "metadata",
  "running",
  "failedOps",
];

export type MetadataIssue = "noArtist" | "noAlbum" | "noArtwork" | "filenameTitle" | "noYear";

const FILENAME_TITLE = /\.(mp3|m4a|flac|wav|ogg|opus|aac|webm)$|^(track|faixa)\s*\d+$|^\d{1,3}[\s._-]+|_{2,}|\b(official (music )?video|lyric video|audio oficial|official audio)\b/i;

export const metadataIssues = (song: Song): MetadataIssue[] => {
  const issues: MetadataIssue[] = [];
  if (!(song.artists ?? []).some((a) => a.role === "primary") || !formatArtists(song).trim()) issues.push("noArtist");
  if (!song.album?.trim()) issues.push("noAlbum");
  if (!song.artwork_media_id && !song.compressed_artwork_media_id) issues.push("noArtwork");
  if (FILENAME_TITLE.test(song.title.trim())) issues.push("filenameTitle");
  return issues;
};

/** Para comparar títulos: sem acentos, maiúsculas, "(Remastered)", "feat.". */
export const normalizeTitle = (title: string): string =>
  title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s*[([][^)\]]*(remaster|version|versão|edit|mix|live|ao vivo|mono|stereo|explicit|official|video|audio|lyric)[^)\]]*[)\]]/g, "")
    .replace(/\s+(feat|ft|featuring|com)\.?\s.*$/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Grupos de duplicados: o mesmo título normalizado e o mesmo artista
 * principal, com durações a menos de 6 s. Devolve id -> tamanho do grupo.
 */
export const duplicateGroups = (songs: readonly Song[]): Map<number, number> => {
  const buckets = new Map<string, Song[]>();
  for (const song of songs) {
    const artist = formatArtists(song).toLowerCase().split(",")[0]?.trim() ?? "";
    const key = `${normalizeTitle(song.title)}\u0000${artist}`;
    if (!normalizeTitle(song.title)) continue;
    const list = buckets.get(key);
    if (list) list.push(song);
    else buckets.set(key, [song]);
  }
  const out = new Map<number, number>();
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    for (const song of list) {
      const twins = list.filter((other) => Math.abs((other.duration ?? 0) - (song.duration ?? 0)) <= 6);
      if (twins.length > 1) out.set(song.id, twins.length);
    }
  }
  return out;
};

export interface SongRowModel {
  song: Song;
  status: SongStatus | undefined;
  ops: Operation[];
  lyrics: LyricsState;
  stems: StemsState;
  analysis: AnalysisState;
  issues: MetadataIssue[];
  duplicates: number;
}

export const isRunning = (op: Operation): boolean => op.status === "pending" || op.status === "processing";

export const matchesProblem = (row: SongRowModel, filter: ProblemFilter): boolean => {
  switch (filter) {
    case "all":
      return true;
    case "noLyrics":
      return row.lyrics === "none";
    case "unsynced":
      return row.lyrics === "plain";
    case "lowConfidence":
      return (row.status?.lyrics.low_lines ?? 0) > 0 || !!row.status?.lyrics.align_error;
    case "rejected":
      return (row.status?.lyrics.rejected ?? 0) > 0;
    case "noStems":
      return row.stems === "none";
    case "stemsFailed":
      return row.stems === "failed";
    case "noAnalysis":
      return row.analysis === "none" || row.analysis === "failed" || row.analysis === "stale";
    case "duplicates":
      return row.duplicates > 1;
    case "metadata":
      return row.issues.length > 0;
    case "running":
      return row.ops.some(isRunning) || row.stems === "running" || row.analysis === "running";
    case "failedOps":
      return row.ops.some((op) => op.status === "failed");
  }
};

export const problemCounts = (rows: readonly SongRowModel[]): Record<ProblemFilter, number> => {
  const counts = Object.fromEntries(PROBLEM_FILTERS.map((f) => [f, 0])) as Record<ProblemFilter, number>;
  for (const row of rows) for (const f of PROBLEM_FILTERS) if (matchesProblem(row, f)) counts[f] += 1;
  return counts;
};

export const buildRows = (
  songs: readonly Song[],
  statuses: ReadonlyMap<number, SongStatus>,
  ops: readonly Operation[],
): SongRowModel[] => {
  const dupes = duplicateGroups(songs);
  const opsBySong = new Map<number, Operation[]>();
  for (const op of ops) {
    const list = opsBySong.get(op.song_id);
    if (list) list.push(op);
    else opsBySong.set(op.song_id, [op]);
  }
  return songs.map((song) => {
    const status = statuses.get(song.id);
    const songOps = opsBySong.get(song.id) ?? [];
    const sep = songOps.find((op) => op.stage === "separate");
    return {
      song,
      status,
      ops: songOps,
      lyrics: lyricsState(status),
      stems: stemsState(status, sep),
      analysis: analysisState(status),
      issues: metadataIssues(song),
      duplicates: dupes.get(song.id) ?? 0,
    };
  });
};

export const textMatches = (song: Song, query: string): boolean => {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = `${song.title} ${formatArtists(song)} ${song.album ?? ""}`.toLowerCase();
  return q.split(/\s+/).every((part) => hay.includes(part));
};

export type SortKey = "added" | "title" | "artist" | "album" | "duration" | "lyrics" | "updated";

const LYRICS_RANK: Record<LyricsState, number> = { none: 0, plain: 1, synced: 2, words: 3 };

export const sortRows = (rows: SongRowModel[], key: SortKey, desc: boolean): SongRowModel[] => {
  const dir = desc ? -1 : 1;
  const text = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });
  const cmp = (a: SongRowModel, b: SongRowModel): number => {
    switch (key) {
      case "title":
        return text(a.song.title, b.song.title);
      case "artist":
        return text(formatArtists(a.song), formatArtists(b.song));
      case "album":
        return text(a.song.album ?? "", b.song.album ?? "");
      case "duration":
        return (a.song.duration ?? 0) - (b.song.duration ?? 0);
      case "lyrics":
        return LYRICS_RANK[a.lyrics] - LYRICS_RANK[b.lyrics];
      case "updated":
        return Date.parse(a.song.updated_at) - Date.parse(b.song.updated_at);
      case "added":
      default:
        return Date.parse(a.song.created_at) - Date.parse(b.song.created_at) || a.song.id - b.song.id;
    }
  };
  return rows.slice().sort((a, b) => cmp(a, b) * dir || a.song.id - b.song.id);
};

/** O passo que faz sentido propor para pôr tempos numa letra. */
export const timingStage = (row: Pick<SongRowModel, "lyrics">): Stage | null =>
  row.lyrics === "none" ? null : row.lyrics === "plain" ? "sync" : "refine";

/** A última operação de cada passo numa música. */
export const latestOp = (ops: readonly Operation[], stage: Stage): Operation | undefined =>
  ops.filter((op) => op.stage === stage).sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))[0];
