/**
 * A gestão das músicas fala só com o próprio Music (backend.omelhorsite.pt,
 * go/music/manage.go): o estado derivado de cada música, a edição da letra
 * com histórico e o reprocessamento de cada passo. Nada aqui passa pelo
 * serviço de importação, por isso este ficheiro vai para todas as
 * plataformas. O que é da importação está em ./importActions.web.ts.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { oms } from "@/api/oms";
import { guardedQueryFn } from "@/api/queries/common";
import { useAuthReady } from "@/auth/guard";
import type { SongId } from "@/domain/ids";

export type Stage = "align" | "refine" | "sync" | "transcribe" | "translate" | "separate" | "analysis";

export interface LyricsStatus {
  synced?: boolean;
  plain?: boolean;
  source?: string;
  lines?: number;
  words?: number;
  words_method?: string;
  low_lines?: number;
  refine?: {
    applied?: boolean;
    at?: string;
    error_before_ms?: number;
    method?: string;
    word_match?: number;
  };
  align_error?: string;
  manual_at?: string;
  rejected?: number;
  miss_at?: string;
  has_original?: boolean;
  history?: number;
  offset_ms?: number;
  translations?: string[];
  language?: string;
}

export interface SeparationStatus {
  vocals?: boolean;
  instrumental?: boolean;
  started_at?: string;
  last?: {
    id: string;
    status: "pending" | "processing" | "complete" | "failed";
    model?: string;
    error?: string;
    created_at?: string;
    finished_at?: string;
  };
}

export interface AnalysisStatus {
  status: "pending" | "complete" | "failed";
  version: number;
  current: boolean;
  error?: string;
  at?: string;
}

export interface SongStatus {
  id: SongId;
  lyrics: LyricsStatus;
  separation: SeparationStatus;
  analysis?: AnalysisStatus;
  audio?: boolean;
  updated_at?: string;
}

export type OperationStatus = "pending" | "processing" | "complete" | "failed" | "canceled";

export interface Operation {
  id: string;
  song_id: SongId;
  stage: Stage;
  target?: string | null;
  step?: string | null;
  status: OperationStatus;
  progress?: number | null;
  error?: string | null;
  result?: Record<string, unknown> | null;
  queue_position?: number | null;
  created_at?: string;
  started_at?: string | null;
  finished_at?: string | null;
  updated_at?: string | null;
  existing?: boolean;
}

export interface ManageIndex {
  songs: SongStatus[];
  operations: Operation[];
  analysis_version: number;
  at: string;
}

export interface LyricsVersion {
  version: string;
  at?: string;
  reason?: string;
  source?: string | null;
  synced?: string | null;
  plain?: string | null;
  word_match?: number;
}

export interface WordRow {
  t: number;
  w: [number, number, string][];
  low?: boolean;
  c?: number;
}

export interface LyricsEdit {
  song_id: SongId;
  synced: string | null;
  plain: string | null;
  source: string | null;
  language: string | null;
  offset_ms: number;
  words: WordRow[] | null;
  words_method?: string | null;
  revision: string;
  refine?: Record<string, unknown> | null;
  align?: Record<string, unknown> | null;
  manual?: { at?: string; lines?: number } | null;
  original_synced?: string | null;
  history: LyricsVersion[];
  rejected: LyricsVersion[];
  translations: string[];
  miss_at?: string | null;
}

export interface ReprocessResult {
  stage: Stage;
  results: { song_id: SongId; operation?: Operation; error?: string }[];
}

/** Os instantes do servidor vêm em UTC, às vezes sem fuso ("…T14:44:35.79"). */
export const parseServerTime = (value: string | null | undefined): number | null => {
  if (!value) return null;
  const withZone = /[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`;
  const ms = Date.parse(withZone);
  return Number.isFinite(ms) ? ms : null;
};

export const manageKeys = {
  index: ["songManage", "index"] as const,
  operations: ["songManage", "operations"] as const,
  lyrics: (id: SongId) => ["songManage", "lyrics", id] as const,
};

export const getManageIndex = (): Promise<ManageIndex> =>
  oms().http.get<ManageIndex>("/songs/manage", { timeoutMs: 60_000 });

export const getOperations = (): Promise<{ operations: Operation[]; at: string }> =>
  oms().http.get("/songs/manage/operations", { timeoutMs: 20_000, retry: false });

export const reprocess = (songIds: SongId[], stage: Stage, target?: string): Promise<ReprocessResult> =>
  oms().http.post<ReprocessResult>(
    "/songs/manage/reprocess",
    { song_ids: songIds, stage, ...(target ? { target } : {}) },
    { retry: false, timeoutMs: 60_000 },
  );

export const getLyricsEdit = (id: SongId): Promise<LyricsEdit> =>
  oms().http.get<LyricsEdit>(`/songs/${id}/lyrics/edit`, { timeoutMs: 20_000 });

export const saveLyrics = (
  id: SongId,
  body: { synced: string | null; plain: string | null; revision: string; offset_ms?: number },
): Promise<LyricsEdit> => oms().http.put<LyricsEdit>(`/songs/${id}/lyrics`, body, { retry: false });

export const clearLyrics = (id: SongId, revision: string): Promise<LyricsEdit> =>
  oms().http.delete<LyricsEdit>(`/songs/${id}/lyrics`, { retry: false, query: { revision } });

export const restoreLyrics = (id: SongId, version: string, revision: string): Promise<LyricsEdit> =>
  oms().http.post<LyricsEdit>(`/songs/${id}/lyrics/restore`, { version, revision }, { retry: false });

/** O estado de todas as músicas da conta (uma pergunta, ~1 MB para 1500). */
export const useManageIndex = () => {
  const authReady = useAuthReady();
  return useQuery({
    queryKey: manageKeys.index,
    queryFn: guardedQueryFn(manageKeys.index, getManageIndex),
    enabled: authReady,
    staleTime: 30_000,
  });
};

export const isActive = (op: Operation): boolean => op.status === "pending" || op.status === "processing";

/**
 * As operações ao vivo: de 2 em 2 segundos enquanto alguma corre, e quando
 * uma acaba o estado da música volta a ler-se (o índice inteiro, que é o que
 * diz se a letra ficou sincronizada, se há voz separada, ...).
 */
export const useOperations = (seed: Operation[] | undefined) => {
  const authReady = useAuthReady();
  const qc = useQueryClient();
  return useQuery({
    queryKey: manageKeys.operations,
    queryFn: async () => {
      const previous = qc.getQueryData<{ operations: Operation[] }>(manageKeys.operations);
      const next = await getOperations();
      const wasActive = new Set((previous?.operations ?? []).filter(isActive).map((op) => op.id));
      const finished = next.operations.filter((op) => wasActive.has(op.id) && !isActive(op));
      if (finished.length > 0) {
        void qc.invalidateQueries({ queryKey: manageKeys.index });
        for (const op of finished) void qc.invalidateQueries({ queryKey: manageKeys.lyrics(op.song_id) });
        void qc.invalidateQueries({ queryKey: ["lyrics"] });
        void qc.invalidateQueries({ queryKey: ["songs"] });
      }
      return next;
    },
    initialData: seed ? { operations: seed, at: "" } : undefined,
    enabled: authReady,
    refetchInterval: (q) => ((q.state.data?.operations ?? []).some(isActive) ? 2_000 : 30_000),
    refetchIntervalInBackground: false,
  });
};

export const useLyricsEdit = (id: SongId | null) => {
  const authReady = useAuthReady();
  const key = id != null ? manageKeys.lyrics(id) : ["songManage", "lyrics", "none"];
  return useQuery({
    queryKey: key,
    queryFn: guardedQueryFn(key, () => getLyricsEdit(id as SongId)),
    enabled: authReady && id != null,
    staleTime: 10_000,
  });
};
