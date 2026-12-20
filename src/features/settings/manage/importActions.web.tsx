/**
 * Web e computador: o que na gestão das músicas passa pelo serviço de
 * importação (oms-music-import). SÓ neste ficheiro `.web.tsx`, com os
 * textos aqui dentro (fora dos catálogos partilhados, que vão para as apps
 * nativas): o par nativo, `./importActions.tsx`, não mostra nada. O servidor
 * da importação recusa as apps nativas por conta própria (403 web_only).
 *
 *  - De onde veio a letra ("Letras via …"), como no leitor da web.
 *  - "Procurar a letra de novo": POST /library_enrichments { kind: lyrics,
 *    ids, replace: true }; a importação procura e o núcleo troca a letra (a
 *    de antes fica nas versões anteriores, por isso desfaz-se no editor).
 *    O pedido segue-se em GET /library_enrichments/:id.
 */
import React, { useEffect, useRef, useState } from "react";
import { Platform, Text, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { oms } from "@/api/oms";
import type { SongId } from "@/domain/ids";
import { getLocale, type Locale } from "@/i18n";
import { sourceCredit } from "@/features/import/sourceCredits";
import { useTheme } from "@/theme/provider";
import { manageKeys } from "./api";
import { Btn, OpProgress, type ToastState } from "./ui";

export const IMPORT_ACTIONS_AVAILABLE = Platform.OS === "web";

const COPY: Record<Locale, Record<string, string>> = {
  pt: {
    search: "Procurar a letra de novo",
    searchMany: "Procurar letras",
    hint: "A importação procura outra vez (lrclib, Genius). Se encontrar, troca a letra; a de agora fica nas versões anteriores.",
    running: "A procurar… {done}/{total}",
    found: "Letras encontradas: {found} · sem resultado: {missed}",
    failed: "A procura falhou. Tenta mais tarde.",
    unavailable: "A importação não está disponível agora.",
  },
  en: {
    search: "Search lyrics again",
    searchMany: "Search lyrics",
    hint: "Import searches again (lrclib, Genius). If it finds lyrics it swaps them; the current ones stay in previous versions.",
    running: "Searching… {done}/{total}",
    found: "Lyrics found: {found} · nothing found: {missed}",
    failed: "The search failed. Try again later.",
    unavailable: "Import is not available right now.",
  },
  lv: {
    search: "Meklēt vārdus vēlreiz",
    searchMany: "Meklēt vārdus",
    hint: "Imports meklē vēlreiz (lrclib, Genius). Ja atrod, aizstāj vārdus; pašreizējie paliek iepriekšējās versijās.",
    running: "Meklē… {done}/{total}",
    found: "Atrasti vārdi: {found} · nekas netika atrasts: {missed}",
    failed: "Meklēšana neizdevās. Mēģini vēlāk.",
    unavailable: "Imports pašlaik nav pieejams.",
  },
};

const copy = (key: string, params: Record<string, string | number> = {}): string => {
  const table = COPY[getLocale()] ?? COPY.pt;
  return Object.entries(params).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), table[key] ?? key);
};

interface Enrichment {
  id: number;
  state: "pending" | "running" | "complete" | "failed" | "cancelled";
  total: number;
  done: number;
  found: number;
  missed: number;
  failed: number;
  error?: string | null;
}

/** "Letras via …": a origem que a importação deixou, só na web. */
export const LyricsOrigin = ({ source }: { source: string | null | undefined }) => {
  const { tokens } = useTheme();
  const line = sourceCredit("lyrics", source ?? null);
  if (!line) return null;
  return <Text style={{ color: tokens.mutedForeground, fontSize: 12 }}>{line}</Text>;
};

const CHUNK = 50;

export const SearchLyricsAgain = ({
  songIds,
  notify,
  compact = false,
}: {
  songIds: SongId[];
  notify: (toast: Omit<ToastState, "id">) => void;
  compact?: boolean;
}) => {
  const qc = useQueryClient();
  const { tokens } = useTheme();
  const [jobs, setJobs] = useState<Enrichment[]>([]);
  const [starting, setStarting] = useState(false);
  const running = jobs.some((j) => j.state === "pending" || j.state === "running");

  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  // Segue os pedidos de 2 em 2 s até acabarem; no fim, a letra volta a ler-se.
  const follow = async (initial: Enrichment[]) => {
    let current = initial;
    while (alive.current && current.some((j) => j.state === "pending" || j.state === "running")) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        current = await Promise.all(
          current.map((j) =>
            j.state === "pending" || j.state === "running"
              ? oms().http.get<Enrichment>(`/library_enrichments/${j.id}`, { retry: false })
              : Promise.resolve(j),
          ),
        );
        if (alive.current) setJobs(current);
      } catch {
        // Uma falha de rede não pára o seguimento.
      }
    }
    if (!alive.current) return;
    const found = current.reduce((n, j) => n + j.found, 0);
    const missed = current.reduce((n, j) => n + j.missed + j.failed, 0);
    const failed = current.some((j) => j.state === "failed");
    notify({ text: failed ? copy("failed") : copy("found", { found, missed }), tone: failed ? "bad" : found > 0 ? "ok" : "warn" });
    void qc.invalidateQueries({ queryKey: manageKeys.index });
    for (const id of songIds) void qc.invalidateQueries({ queryKey: manageKeys.lyrics(id) });
    void qc.invalidateQueries({ queryKey: ["lyrics"] });
  };

  const start = async () => {
    setStarting(true);
    try {
      const created: Enrichment[] = [];
      for (let i = 0; i < songIds.length; i += CHUNK) {
        created.push(
          await oms().http.post<Enrichment>(
            "/library_enrichments",
            { kind: "lyrics", ids: songIds.slice(i, i + CHUNK), replace: true },
            { retry: false },
          ),
        );
      }
      setJobs(created);
      void follow(created);
    } catch {
      notify({ text: copy("unavailable"), tone: "bad" });
    } finally {
      setStarting(false);
    }
  };

  const total = jobs.reduce((n, j) => n + j.total, 0);
  const done = jobs.reduce((n, j) => n + j.done, 0);
  return (
    <View style={{ gap: 6 }}>
      <Btn
        small={compact}
        icon="search"
        label={songIds.length > 1 ? `${copy("searchMany")} (${songIds.length})` : copy("search")}
        onPress={() => void start()}
        busy={starting || running}
        hint={copy("hint")}
      />
      {running ? (
        <View style={{ gap: 4 }}>
          <Text style={{ color: tokens.mutedForeground, fontSize: 12 }}>{copy("running", { done, total })}</Text>
          <OpProgress value={total > 0 ? (done / total) * 100 : null} />
        </View>
      ) : null}
    </View>
  );
};
