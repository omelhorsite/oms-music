/**
 * Android: "Procurar actualizações" no perfil (pedido do João, 2026-11-17).
 * O aviso do arranque (updateToast) só pergunta de 6 em 6 horas; aqui a
 * pessoa pergunta já. Fora do Android não aparece (o iPhone actualiza pela
 * loja e a web está sempre na última), nem no build da Google Play
 * (distribution.ts), que a loja actualiza.
 *
 * Cada toque tem de dar uma resposta que se veja (2026-12-17: "carrego e
 * não aparece nada"). Antes, o resultado era só a linha pequena por baixo do
 * rótulo. Agora: versão nova abre um diálogo com a versão e "Descarregar";
 * já na mais recente, ou sem net, aparece também um toast do sistema.
 *
 * Textos aqui, como no updateToast: frases só desta peça.
 */
import React, { useState } from "react";
import { ActivityIndicator, Linking, Platform, ToastAndroid } from "react-native";
import Constants from "expo-constants";
import { SettingsRow } from "@/features/settings/ui";
import { haptics } from "@/lib/haptics";
import { useLocale, type Locale } from "@/i18n";
import { useTheme } from "@/theme/provider";
import { ConfirmDialog } from "@/ui";
import { isPlayBuild } from "./distribution";
import { APK_URL, fetchLatest, myVersionCode, type LatestApk } from "./updateToast";

type State = "idle" | "checking" | "latest" | "found" | "offline";

type Copy = Record<Exclude<State, "idle">, string> & {
  label: string;
  version: string;
  foundTitle: string;
  foundMessage: string;
  download: string;
  later: string;
};

const COPY: Record<Locale, Copy> = {
  pt: {
    label: "Procurar actualizações",
    version: "Versão {v}",
    checking: "A procurar…",
    latest: "Tens a versão mais recente ({v})",
    found: "Há uma versão nova ({n})",
    offline: "Sem ligação. Tenta outra vez",
    foundTitle: "Há uma versão nova",
    foundMessage:
      "A versão {n} está pronta (tens a {v}). Descarrega o APK e instala-o por cima: as tuas músicas e transferências ficam.",
    download: "Descarregar",
    later: "Agora não",
  },
  en: {
    label: "Check for updates",
    version: "Version {v}",
    checking: "Checking…",
    latest: "You're on the latest version ({v})",
    found: "New version available ({n})",
    offline: "No connection. Try again",
    foundTitle: "A new version is ready",
    foundMessage:
      "Version {n} is ready (you have {v}). Download the APK and install it over this one: your music and downloads stay.",
    download: "Download",
    later: "Not now",
  },
  lv: {
    label: "Meklēt atjauninājumus",
    version: "Versija {v}",
    checking: "Meklē…",
    latest: "Jums ir jaunākā versija ({v})",
    found: "Ir jauna versija ({n})",
    offline: "Nav savienojuma. Mēģiniet vēlreiz",
    foundTitle: "Ir jauna versija",
    foundMessage:
      "Versija {n} ir gatava (jums ir {v}). Lejupielādējiet APK un instalējiet to virsū: jūsu mūzika un lejupielādes paliek.",
    download: "Lejupielādēt",
    later: "Ne tagad",
  },
};

export const AndroidUpdateRow = ({ first = false }: { first?: boolean }) => {
  const [state, setState] = useState<State>("idle");
  const [latest, setLatest] = useState<LatestApk | null>(null);
  const [dialog, setDialog] = useState(false);
  const { tokens } = useTheme();
  const copy = COPY[useLocale()] ?? COPY.pt;
  if (Platform.OS !== "android" || isPlayBuild()) return null;

  const version = Constants.expoConfig?.version ?? "";
  const fill = (text: string): string =>
    text.replace("{v}", version).replace("{n}", latest?.versionName ?? "");
  const detail = fill(state === "idle" ? copy.version : copy[state]);

  const say = (text: string): void => ToastAndroid.show(text, ToastAndroid.LONG);

  const check = async (): Promise<void> => {
    if (state === "checking") return;
    haptics.tap();
    setState("checking");
    // Um mínimo à vista: uma resposta instantânea parece que nem procurou.
    const [found] = await Promise.all([
      fetchLatest(),
      new Promise((resolve) => setTimeout(resolve, 600)),
    ]);
    if (found == null) {
      haptics.error();
      setState("offline");
      say(copy.offline);
      return;
    }
    setLatest(found);
    if (found.versionCode > myVersionCode()) {
      haptics.success();
      setState("found");
      setDialog(true);
      return;
    }
    haptics.success();
    setState("latest");
    say(copy.latest.replace("{v}", version));
  };

  return (
    <>
      <SettingsRow
        first={first}
        icon="refresh-cw"
        label={copy.label}
        detail={detail}
        onPress={() => (state === "found" ? setDialog(true) : void check())}
        trailing={state === "checking" ? <ActivityIndicator size="small" color={tokens.mutedForeground} /> : undefined}
      />
      <ConfirmDialog
        visible={dialog}
        title={copy.foundTitle}
        message={fill(copy.foundMessage)}
        confirmLabel={copy.download}
        cancelLabel={copy.later}
        onConfirm={() => {
          setDialog(false);
          void Linking.openURL(APK_URL);
        }}
        onCancel={() => setDialog(false)}
      />
    </>
  );
};
