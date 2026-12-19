/**
 * As frases das importações no chat do assistente. Ficam AQUI, num ficheiro
 * .web.ts, e não nos catálogos de i18n: os catálogos vão dentro das apps
 * nativas, e nelas nada pode falar de trazer música de fora
 * (docs/app-store.md, src/boot/__tests__/appStore.test.ts).
 */
import { getLocale, type Locale } from "@/i18n";

const STRINGS = {
  pt: {
    title: "Importações",
    loading: "A ver as importações…",
    error: "Não deu para ver as importações. Toca para tentar outra vez.",
    empty: "Ainda não tens importações.",
    open: "Abrir a página de importar",
    queued: "Na fila",
    listing: "A ler o link…",
    progress: "A importar {done} de {total}",
    percent: "A importar · {pct}%",
    running: "A importar…",
    done: "Importada",
    doneOne: "1 música importada",
    doneMany: "{count} músicas importadas",
    review: "Precisa de revisão",
    failed: "Falhou",
    cancelled: "Cancelada",
    notFound: "Não encontrei isso para importar. Experimenta com o artista e o título, ou cola o link.",
    albumNeedsLink: "Não encontrei esse álbum pelo nome. Cola o link dele (Spotify, YouTube Music, Bandcamp…) e eu importo-o.",
    failedStart: "Não deu para importar isso agora.",
    started: "A importar {label}.",
  },
  en: {
    title: "Imports",
    loading: "Checking your imports…",
    error: "Couldn't load your imports. Tap to try again.",
    empty: "You have no imports yet.",
    open: "Open the import page",
    queued: "Queued",
    listing: "Reading the link…",
    progress: "Importing {done} of {total}",
    percent: "Importing · {pct}%",
    running: "Importing…",
    done: "Imported",
    doneOne: "1 song imported",
    doneMany: "{count} songs imported",
    review: "Needs review",
    failed: "Failed",
    cancelled: "Cancelled",
    notFound: "I couldn't find that to import. Try the artist and title, or paste the link.",
    albumNeedsLink: "I couldn't find that album by name. Paste its link (Spotify, YouTube Music, Bandcamp…) and I'll import it.",
    failedStart: "Could not import that right now.",
    started: "Importing {label}.",
  },
  lv: {
    title: "Importi",
    loading: "Pārbaudu importus…",
    error: "Neizdevās ielādēt importus. Pieskaries, lai mēģinātu vēlreiz.",
    empty: "Tev vēl nav importu.",
    open: "Atvērt importa lapu",
    queued: "Rindā",
    listing: "Lasu saiti…",
    progress: "Importē {done} no {total}",
    percent: "Importē · {pct}%",
    running: "Importē…",
    done: "Importēta",
    doneOne: "1 dziesma importēta",
    doneMany: "Importētas dziesmas: {count}",
    review: "Jāpārskata",
    failed: "Neizdevās",
    cancelled: "Atcelts",
    notFound: "Neatradu, ko importēt. Pamēģini ar izpildītāju un nosaukumu vai ielīmē saiti.",
    albumNeedsLink: "Neatradu šo albumu pēc nosaukuma. Ielīmē tā saiti (Spotify, YouTube Music, Bandcamp…), un es to importēšu.",
    failedStart: "Pašlaik to neizdevās importēt.",
    started: "Importēju {label}.",
  },
} satisfies Record<Locale, Record<string, string>>;

export type ImportStringKey = keyof (typeof STRINGS)["pt"];

export const importText = (key: ImportStringKey, params: Record<string, string | number> = {}, locale: Locale = getLocale()): string =>
  (STRINGS[locale] ?? STRINGS.pt)[key].replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ""));
