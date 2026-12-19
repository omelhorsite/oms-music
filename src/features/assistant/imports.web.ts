/**
 * Web e computador: as importações que o assistente pede vão ao serviço de
 * importação (oms-music-import) pelos mesmos caminhos da página de importar,
 * que o Traefik encaminha para lá. SÓ neste ficheiro .web.ts (docs/app-store.md):
 * o Metro não o leva para iOS nem Android, e o servidor só manda estas
 * acções a pedidos que vêm de um browser com a app web (assistantWebClient).
 */
import { oms } from "@/api/oms";
import { importText } from "./importStrings.web";

export type ImportAction =
  | { action: "import_link"; url: string }
  | { action: "follow_artist"; artist: string }
  | { action: "sync_playlist_link"; url: string }
  | { action: "import_search"; query: string; kind: "track" | "album" }
  | { action: "show_imports" };

/** O que uma importação começou: o chat diz o que vai entrar. */
export interface ImportStarted {
  id?: number;
  /** «Título», de Artista - o que a pesquisa encontrou. */
  label?: string;
}

/** Porque é que uma importação não começou, para o chat o dizer. */
export type ImportFailure = "not_found" | "album_needs_link" | "rejected" | "failed";

/** `detail` is the sentence the chat shows, already in the user's language. */
export class ImportError extends Error {
  readonly detail: string;
  constructor(
    readonly reason: ImportFailure,
    detail?: string,
  ) {
    super(reason);
    this.detail =
      detail ??
      importText(reason === "not_found" ? "notFound" : reason === "album_needs_link" ? "albumNeedsLink" : "failedStart");
  }
}

export const IMPORT_ACTIONS = new Set(["import_link", "follow_artist", "sync_playlist_link", "import_search", "show_imports"]);

interface ArtistHit {
  id?: string;
  spotify_id?: string;
  name?: string;
}

interface SearchHit {
  title?: string;
  artist?: string;
  source_url?: string;
}

interface LinkImportRow {
  id?: number;
  title?: string | null;
}

const sameName = (a: string, b: string): boolean =>
  a.localeCompare(b, undefined, { sensitivity: "base" }) === 0;

/** O 422 do serviço traz a frase certa ("Esse link não se pode importar assim."). */
const rejected = (error: unknown): never => {
  const body = (error as { body?: { message?: unknown } } | null)?.body;
  const status = (error as { status?: number } | null)?.status;
  if (status === 422) {
    throw new ImportError("rejected", typeof body?.message === "string" ? body.message : undefined);
  }
  throw new ImportError("failed");
};

const importLink = async (url: string, mode?: "sync"): Promise<LinkImportRow> =>
  oms()
    .http.post<LinkImportRow>("/link_imports", mode ? { url, mode } : { url }, { retry: false, timeoutMs: 45_000 })
    .catch(rejected);

export const runImportAction = async (action: ImportAction): Promise<ImportStarted | void> => {
  switch (action.action) {
    // Qualquer link (Spotify, YouTube, mixes, SoundCloud, Deezer…): o serviço
    // de importar percebe o que é, como a caixa "Cola um link".
    case "import_link": {
      const row = await importLink(action.url);
      return { id: row.id, label: row.title ?? undefined };
    }
    case "sync_playlist_link": {
      const row = await importLink(action.url, "sync");
      return { id: row.id, label: row.title ?? undefined };
    }
    // Pelo nome: a pesquisa da página de importar (Spotify, iTunes e YouTube),
    // e o primeiro resultado entra pelo link dele.
    case "import_search": {
      const found = await oms()
        .http.get<{ tracks?: SearchHit[]; albums?: SearchHit[] }>("/music/external_search", {
          query: { q: action.query, kind: action.kind, source: "all" },
          retry: false,
          timeoutMs: 30_000,
        })
        .catch(() => {
          throw new ImportError("failed");
        });
      const hits = (action.kind === "album" ? found.albums : found.tracks) ?? [];
      const hit = hits.find((h) => h.source_url);
      if (!hit?.source_url) {
        throw new ImportError(action.kind === "album" ? "album_needs_link" : "not_found");
      }
      const row = await importLink(hit.source_url);
      const label = hit.title ? `«${hit.title}»${hit.artist ? `, ${hit.artist}` : ""}` : undefined;
      return { id: row.id, label };
    }
    case "follow_artist": {
      const found = await oms().http.get<{ spotify?: ArtistHit[] }>("/artist_imports/search", {
        query: { q: action.artist },
        retry: false,
      });
      const hits = found.spotify ?? [];
      const hit = hits.find((h) => h.name && sameName(h.name, action.artist)) ?? hits[0];
      const id = hit?.spotify_id ?? hit?.id;
      if (!id) throw new ImportError("not_found");
      await oms().http.post(
        "/artist_syncs",
        { spotify_artist_id: id, spotify_artist_name: hit?.name ?? action.artist },
        { retry: false },
      );
      return { label: hit?.name ?? action.artist };
    }
    case "show_imports":
      return;
  }
};
