/**
 * iOS e Android: NADA da importação (regra do dono). Este é o par nativo de
 * `./importActions.web.tsx`: as mesmas exportações, que não mostram nada e
 * não fazem pedidos. O Metro escolhe o `.web.tsx` só na web e no computador,
 * por isso nenhum endereço, texto ou chamada da importação entra nas apps
 * nativas. O servidor da importação também recusa as apps nativas
 * (403 web_only), por isso esconder não é a única barreira.
 *
 * Mantém este ficheiro sem nomes de serviços nem caminhos da importação.
 */
import type { SongId } from "@/domain/ids";
import type { ToastState } from "./ui";

export const IMPORT_ACTIONS_AVAILABLE = false;

export const LyricsOrigin = (_props: { source: string | null | undefined }) => null;

export const SearchLyricsAgain = (_props: {
  songIds: SongId[];
  notify: (toast: Omit<ToastState, "id">) => void;
  compact?: boolean;
}) => null;
