/**
 * iOS e Android: o assistente nunca importa (docs/app-store.md). O servidor
 * nunca manda estas acções às apps nativas (assistantWebClient no Go) e,
 * mesmo que mandasse, aqui não há nada que as execute nem que fale com o
 * serviço de importação. A versão da web e do computador está em
 * ./imports.web.ts.
 */
export type ImportAction =
  | { action: "import_link"; url: string }
  | { action: "follow_artist"; artist: string }
  | { action: "sync_playlist_link"; url: string }
  | { action: "import_search"; query: string; kind: "track" | "album" }
  | { action: "show_imports" };

export interface ImportStarted {
  id?: number;
  label?: string;
}

export type ImportFailure = "not_found" | "album_needs_link" | "rejected" | "failed";

export class ImportError extends Error {
  readonly detail: string;
  constructor(
    readonly reason: ImportFailure,
    detail?: string,
  ) {
    super(reason);
    this.detail = detail ?? "";
  }
}

/** Nenhuma: nas apps nativas uma acção destas é ignorada. */
export const IMPORT_ACTIONS = new Set<string>();

export const runImportAction = async (_action: ImportAction): Promise<ImportStarted | void> => {};
