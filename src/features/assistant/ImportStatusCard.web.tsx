/**
 * O estado das importações dentro do chat do assistente (web e computador
 * só; a versão nativa em ./ImportStatusCard.tsx não desenha nada). Lê o
 * GET /link_imports do serviço de importação, o mesmo da página de
 * importar, e volta a ler a cada 2,5 s enquanto houver alguma a andar.
 */
import React from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { oms } from "@/api/oms";
import { useLocale } from "@/i18n";
import { useTheme } from "@/theme/provider";
import { ArtworkImage, Icon } from "@/ui";
import { pageType } from "@/ui/page";
import { importText, type ImportStringKey } from "./importStrings.web";

const IMPORT_PAGE = "https://import.omelhorsite.pt/";
const SHOWN = 4;
const ACTIVE = new Set(["pending", "listing", "importing"]);

interface Counts {
  total?: number;
  imported?: number;
  deduped?: number;
  failed?: number;
  active?: number;
}

interface LinkImport {
  id: number;
  title?: string | null;
  subtitle?: string | null;
  label?: string | null;
  url?: string;
  cover?: string | null;
  state: string;
  error?: string | null;
  counts?: Counts | null;
  operation?: { progress_pct?: number | null; progress_message?: string | null } | null;
}

export const assistantImportsKey = ["assistant", "linkImports"] as const;

const useLinkImports = () =>
  useQuery({
    queryKey: assistantImportsKey,
    queryFn: () => oms().http.get<{ items: LinkImport[] }>("/link_imports", { retry: false }),
    refetchInterval: (query) =>
      (query.state.data?.items ?? []).slice(0, SHOWN).some((item) => ACTIVE.has(item.state)) ? 2500 : false,
    staleTime: 0,
  });

const stateLabel = (item: LinkImport): string => {
  const c = item.counts ?? {};
  const done = (c.imported ?? 0) + (c.deduped ?? 0);
  const say = (key: ImportStringKey, params?: Record<string, string | number>) => importText(key, params);
  switch (item.state) {
    case "pending":
      return say("queued");
    case "listing":
      return say("listing");
    case "importing": {
      if ((c.total ?? 0) > 1) return say("progress", { done, total: c.total ?? 0 });
      const pct = item.operation?.progress_pct;
      return pct != null ? say("percent", { pct: Math.round(pct) }) : say("running");
    }
    case "complete":
      if ((c.total ?? 0) <= 1) return say("done");
      return done === 1 ? say("doneOne") : say("doneMany", { count: done });
    case "review":
      return say("review");
    case "failed":
      return item.error ?? say("failed");
    case "cancelled":
    case "dismissed":
      return say("cancelled");
    default:
      return item.state;
  }
};

export const ImportStatusCard = () => {
  // Re-render when the language changes.
  useLocale();
  const { tokens } = useTheme();
  const query = useLinkImports();
  const items = (query.data?.items ?? []).slice(0, SHOWN);

  return (
    <View style={{ borderTopWidth: 1, borderBottomWidth: 1, borderColor: tokens.border, paddingVertical: 10, gap: 10 }}>
      <Text style={[pageType.meta, { color: tokens.mutedForeground, fontWeight: "600" }]}>{importText("title")}</Text>
      {query.isPending ? (
        <Text style={[pageType.meta, { color: tokens.mutedForeground }]}>{importText("loading")}</Text>
      ) : query.isError ? (
        <Pressable onPress={() => void query.refetch()}>
          <Text style={[pageType.meta, { color: tokens.mutedForeground }]}>{importText("error")}</Text>
        </Pressable>
      ) : items.length === 0 ? (
        <Text style={[pageType.meta, { color: tokens.mutedForeground }]}>{importText("empty")}</Text>
      ) : (
        items.map((item) => {
          const active = ACTIVE.has(item.state);
          const failed = item.state === "failed";
          return (
            <View key={item.id} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <ArtworkImage uri={item.cover ?? null} size={40} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={[pageType.body, { color: tokens.foreground, fontWeight: "500" }]}>
                  {item.title || item.label || item.url}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[pageType.meta, { color: failed ? tokens.destructive : tokens.mutedForeground }]}
                >
                  {[item.subtitle, stateLabel(item)].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <Icon
                name={active ? "refresh-cw" : failed ? "alert-circle" : item.state === "complete" ? "check" : "clock"}
                size={16}
                color={tokens.mutedForeground}
              />
            </View>
          );
        })
      )}
      <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(IMPORT_PAGE)}>
        <Text style={[pageType.meta, { color: tokens.primary, fontWeight: "600" }]}>{importText("open")}</Text>
      </Pressable>
    </View>
  );
};
