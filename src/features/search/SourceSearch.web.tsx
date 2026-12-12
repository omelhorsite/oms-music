import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import { oms } from "@/api/oms";
import { useSessionStore } from "@/auth/session";
import { getTauriGlobals } from "@/desktop/tauri";
import { isApiError } from "@/domain/api";
import { formatDuration } from "@/domain/format";
import { useLocale } from "@/i18n";
import { useTheme } from "@/theme/provider";
import { useGutter } from "@/ui/page";
import { following, hitsFor, importPayload, searchHref, SOURCES, type Hit, type Job, type Source } from "./sourceSearchModel.web";

// Keep provider names and all related strings out of shared native catalogues.
const COPY = {
  pt: {
    changed: "A conta mudou. Atualiza a página.",
    search: "Procurar também em", searching: "A procurar…", empty: "Sem resultados.",
    failed: "A pesquisa falhou.", retry: "Tentar de novo", link: "Liga a tua conta no OMS Import.",
    unavailable: "Indisponível nesta conta.", open: "Abrir no OMS Import", add: "Importar",
    queued: "Pedido enviado", done: "Na biblioteca", review: "Rever no OMS Import", channel: "Canal",
  },
  en: {
    changed: "Your account changed. Reload the page.",
    search: "Also search on", searching: "Searching…", empty: "No results.",
    failed: "Search failed.", retry: "Try again", link: "Connect your account in OMS Import.",
    unavailable: "Unavailable for this account.", open: "Open in OMS Import", add: "Import",
    queued: "Request sent", done: "In library", review: "Review in OMS Import", channel: "Channel",
  },
  lv: {
    changed: "Konts ir mainīts. Pārlādē lapu.",
    search: "Meklēt arī", searching: "Meklē…", empty: "Nav rezultātu.",
    failed: "Meklēšana neizdevās.", retry: "Mēģināt vēlreiz", link: "Pievieno savu kontu OMS Import.",
    unavailable: "Šim kontam nav pieejams.", open: "Atvērt OMS Import", add: "Importēt",
    queued: "Pieprasījums nosūtīts", done: "Bibliotēkā", review: "Pārskatīt OMS Import", channel: "Kanāls",
  },
};

function openImport(url = "https://import.omelhorsite.pt/") {
  const tauri = getTauriGlobals();
  if (tauri) void tauri.core.invoke("open_import_page").catch(() => undefined);
  else window.open(url, "_blank", "noopener,noreferrer");
}

function Result({ track, owner }: { track: Hit; owner: string }) {
  const copy = COPY[useLocale()];
  const { tokens } = useTheme();
  const add = useMutation({
    mutationFn: () => oms().http.post<Job>("/song_imports", importPayload(track), {
      retry: false, headers: { "X-OMS-Expected-User": owner },
    }),
    networkMode: "always",
    retry: false,
  });
  const job = useQuery({
    queryKey: ["importProgress", owner, add.data?.id],
    enabled: following(add.data),
    queryFn: ({ signal }) => oms().http.get<Job>(`/song_imports/${add.data?.id}`, {
      signal, retry: false, headers: { "X-OMS-Expected-User": owner },
    }),
    gcTime: 0,
    retry: false,
    refetchInterval: ({ state }) => following(state.data) && state.dataUpdateCount < 30 ? 4000 : false,
  });
  const state = (job.data ?? add.data)?.state;
  const changed = [job.error, add.error].some((error) => isApiError(error) && error.status === 412);
  const review = state === "review";
  const retry = add.isError || state === "failed" || state === "cancelled" || state === "dismissed";
  const label = changed ? copy.changed : retry ? copy.retry : add.isPending ? "…" : state === "complete" ? copy.done
    : review ? copy.review : add.isSuccess ? copy.queued : copy.add;
  const artist = track.artist && track.source === "youtube" ? `${copy.channel} · ${track.artist}` : track.artist;
  const meta = [artist, track.album, track.duration_ms && formatDuration(track.duration_ms / 1000)].filter(Boolean);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 5 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: tokens.foreground, fontSize: 15 }}>{track.title}</Text>
        <Text numberOfLines={1} style={{ color: tokens.mutedForeground, fontSize: 13 }}>{meta.join(" · ")}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} · ${track.title}`}
        disabled={changed || add.isPending || (add.isSuccess && !retry && !review)}
        onPress={() => review ? openImport() : add.mutate()}
        style={{ minHeight: 44, maxWidth: "55%", justifyContent: "center" }}
      >
        <Text accessibilityLiveRegion="polite" style={{ fontSize: 13, fontWeight: "600", color: retry ? tokens.destructive : tokens.foreground }}>
          {label}
        </Text>
      </Pressable>
    </View>
  );
}

function Matches({ source, term, owner }: { source: Source; term: string; owner: string }) {
  const copy = COPY[useLocale()];
  const { tokens } = useTheme();
  const result = useQuery({
    queryKey: ["sourceSearch", owner, source, term],
    queryFn: async ({ signal }) => {
      const response = await oms().http.get<{ tracks: Hit[] }>("/music/external_search", {
        query: { q: term, kind: "track", source }, signal, retry: false, timeoutMs: 50_000,
        headers: { "X-OMS-Expected-User": owner },
      });
      return hitsFor(source, response.tracks);
    },
    retry: false,
    staleTime: 60_000,
    gcTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const status = isApiError(result.error) ? result.error.status : null;
  const message = result.isPending ? copy.searching : status === 412 ? copy.changed : status === 409 ? copy.link : status === 403 ? copy.unavailable
    : result.isError ? copy.failed : !result.data?.length ? copy.empty : null;
  return (
    <View style={{ paddingBottom: 8 }}>
      {message && <Text accessibilityLiveRegion="polite" style={{ color: tokens.mutedForeground }}>{message}</Text>}
      {!result.isError && result.data?.map((track) => <Result key={track.source_id} track={track} owner={owner} />)}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
        {result.isError && status !== 403 && status !== 409 && status !== 412 ? (
          <Pressable accessibilityRole="button" onPress={() => void result.refetch()} style={{ paddingVertical: 12 }}>
            <Text style={{ color: tokens.foreground }}>{copy.retry}</Text>
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="link" onPress={() => openImport(searchHref(source, term))} style={{ paddingVertical: 12 }}>
          <Text style={{ color: tokens.mutedForeground, fontSize: 13 }}>{copy.open} ↗</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Choices({ term, owner, compact }: { term: string; owner: string; compact?: boolean }) {
  const copy = COPY[useLocale()];
  const { tokens } = useTheme();
  const gutter = useGutter();
  const [selected, setSelected] = useState<Source | null>(null);
  return (
    <View style={{ paddingHorizontal: compact ? 24 : gutter }}>
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 14 }}>
        <Text style={{ fontSize: 13, color: tokens.mutedForeground }}>{copy.search}</Text>
        {(Object.keys(SOURCES) as Source[]).map((source) => (
          <Pressable key={source} accessibilityRole="button"
            accessibilityLabel={`${copy.search} ${SOURCES[source]} · ${term}`}
            accessibilityState={{ expanded: selected === source }}
            onPress={() => setSelected(selected === source ? null : source)}
            style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}
          >
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens.foreground,
              textDecorationLine: selected === source ? "underline" : "none" }}>{SOURCES[source]}</Text>
          </Pressable>
        ))}
      </View>
      {selected && <Matches key={selected} source={selected} term={term} owner={owner} />}
    </View>
  );
}

export default function SourceSearch({ term, compact }: { term: string; compact?: boolean }) {
  const owner = useSessionStore((s) => s.status === "authed" && !s.verifying && !s.offlineBoot
    ? s.user?.id ?? s.session?.user_id : null);
  const query = term.trim();
  if (!owner || !query || query.length > 256) return null;
  // Typing and switching accounts both revoke the previous selection. Only a
  // deliberate choice of provider can send another term outside the library.
  return <Choices key={JSON.stringify([owner, query])} term={query} owner={owner} compact={compact} />;
}
