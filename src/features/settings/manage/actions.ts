/**
 * Pedir um passo outra vez (uma música ou muitas): as operações novas
 * entram logo na lista ao vivo (o progresso aparece sem esperar pela
 * próxima leitura) e o resultado diz-se num aviso.
 */
import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { isApiError } from "@/domain/api";
import type { SongId } from "@/domain/ids";
import { useT } from "@/i18n";
import { haptics } from "@/lib/haptics";
import { useApiErrorMessage } from "../ui";
import { manageKeys, reprocess, type Operation, type Stage } from "./api";
import type { ToastState } from "./ui";

const K = "native.settings.manage";

export const mergeOperations = (current: Operation[], incoming: Operation[]): Operation[] => {
  const byId = new Map(current.map((op) => [op.id, op]));
  const out = current.filter((op) => !incoming.some((n) => n.song_id === op.song_id && n.stage === op.stage));
  for (const op of incoming) out.unshift({ ...byId.get(op.id), ...op, created_at: op.created_at ?? new Date().toISOString() });
  return out;
};

export const useReprocess = (notify: (toast: Omit<ToastState, "id">) => void) => {
  const t = useT();
  const qc = useQueryClient();
  const errorMessage = useApiErrorMessage();
  const [busy, setBusy] = useState<string | null>(null);

  const run = useCallback(
    async (songIds: SongId[], stage: Stage, target?: string): Promise<boolean> => {
      if (songIds.length === 0) return false;
      const key = `${stage}:${songIds.join(",")}`;
      setBusy(key);
      try {
        const res = await reprocess(songIds, stage, target);
        const started = res.results.filter((r) => r.operation).map((r) => r.operation as Operation);
        const skipped = res.results.filter((r) => r.error);
        qc.setQueryData<{ operations: Operation[]; at: string }>(manageKeys.operations, (prev) => ({
          operations: mergeOperations(prev?.operations ?? [], started),
          at: prev?.at ?? "",
        }));
        const reasons = [...new Set(skipped.map((r) => t(`${K}.reason.${r.error}`)))].join(", ");
        const parts = [
          started.length > 0 ? t(`${K}.result.started`, { count: started.length }) : null,
          skipped.length > 0 ? t(`${K}.result.skipped`, { count: skipped.length, reasons }) : null,
        ].filter(Boolean);
        if (started.length > 0) haptics.success();
        notify({ text: parts.join(" · "), tone: started.length > 0 ? "ok" : "warn" });
        return started.length > 0;
      } catch (e) {
        haptics.error();
        notify({
          text: isApiError(e) && e.status === 429 ? t(`${K}.result.rateLimited`) : errorMessage(e),
          tone: "bad",
        });
        return false;
      } finally {
        setBusy(null);
      }
    },
    [qc, t, notify, errorMessage],
  );

  return { run, busy };
};
