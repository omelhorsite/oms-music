/**
 * A barra de baixo do leitor com nomes (auditoria 2026-12-12, melhoria 09).
 *
 * Eram sete ícones sem texto, dois deles microfones: a letra num, o karaoke
 * no outro, e o karaoke APAGADO sem stems, sem dizer porquê. A base passa a
 * ser «Dispositivos», «Letras», «Fila» e «Mais», cada um com o nome por
 * baixo. A Jam ganha lugar fixo enquanto há uma sessão; o modo que se abriu
 * pelo «Mais» (karaoke, áudio) aparece ao lado enquanto está aceso, para se
 * saber onde se está e sair com um toque. O karaoke deixa de ser um botão
 * morto: «Cantar» com stems, «Preparar karaoke» sem eles (leva à separação,
 * que tem o progresso e o cancelar), indisponível só onde não há stems
 * possíveis (músicas da jam, intervenções do DJ).
 *
 * Puro: a decisão vive aqui e é testada; controls.tsx só desenha.
 */
import type { PlayerMode } from "./mode";

export type KaraokeAvailability = "ready" | "needsStems" | "unavailable";

interface KaraokeSong {
  jam_song?: unknown;
  dj_clip?: unknown;
  vocals_media_id?: unknown;
  instrumental_media_id?: unknown;
}

export const karaokeAvailability = (song: KaraokeSong | null | undefined): KaraokeAvailability => {
  if (!song || song.jam_song || song.dj_clip) return "unavailable";
  return song.vocals_media_id && song.instrumental_media_id ? "ready" : "needsStems";
};

/** Os modos que vivem no «Mais» e ganham lugar na barra só quando acesos. */
export type OverflowMode = "karaoke" | "settings";

export interface ModeBarSlots {
  /** A Jam tem lugar fixo durante uma sessão (ou com o modo aceso). */
  showJam: boolean;
  /** O modo do «Mais» que está aceso, com lugar próprio para sair dele. */
  activeOverflow: OverflowMode | null;
}

export const modeBarSlots = (mode: PlayerMode, inJam: boolean): ModeBarSlots => ({
  showJam: inJam || mode === "jam",
  activeOverflow: mode === "karaoke" || mode === "settings" ? mode : null,
});

export type MoreItemId = "karaoke" | "jam" | "visualizer" | "settings" | "cover";

export interface MoreItem {
  id: MoreItemId;
  labelKey: string;
  hintKey?: string;
  icon: "mic" | "users" | "maximize" | "audio-waveform" | "disc";
  disabled: boolean;
  active: boolean;
}

const K = "native.player";

/**
 * O que o «Mais» oferece. Sem a Jam quando ela já está na barra; com
 * «Voltar à capa» quando há outra vista no palco (para quem não sabe que
 * tocar no botão aceso também volta).
 */
export const moreItems = (
  mode: PlayerMode,
  inJam: boolean,
  karaoke: KaraokeAvailability,
): MoreItem[] => {
  const slots = modeBarSlots(mode, inJam);
  const items: MoreItem[] = [];
  if (mode !== "artwork") {
    items.push({
      id: "cover",
      labelKey: `${K}.backToCover`,
      icon: "disc",
      disabled: false,
      active: false,
    });
  }
  items.push({
    id: "karaoke",
    labelKey:
      karaoke === "ready"
        ? `${K}.karaokeSing`
        : karaoke === "needsStems"
          ? `${K}.karaokePrepare`
          : `${K}.karaokeUnavailable`,
    hintKey:
      karaoke === "ready"
        ? `${K}.karaokeSingHint`
        : karaoke === "needsStems"
          ? `${K}.karaokePrepareHint`
          : undefined,
    icon: "mic",
    // Já aceso, continua a ser a saída mesmo que a música nova não sirva.
    disabled: karaoke === "unavailable" && mode !== "karaoke",
    active: mode === "karaoke",
  });
  if (!slots.showJam) {
    items.push({
      id: "jam",
      labelKey: "components.music.BottomBar.jam",
      icon: "users",
      disabled: false,
      active: false,
    });
  }
  items.push({
    id: "visualizer",
    labelKey: "native.viz.title",
    icon: "maximize",
    disabled: false,
    active: false,
  });
  items.push({
    id: "settings",
    labelKey: `${K}.audioSettings`,
    icon: "audio-waveform",
    disabled: false,
    active: mode === "settings",
  });
  return items;
};

/**
 * Para onde vai «Cantar» / «Preparar karaoke»: o karaoke com stems; sem eles,
 * as definições de áudio, onde está a separação (com progresso e cancelar).
 * Tocar no modo já aceso volta à capa.
 */
export const karaokeTarget = (
  mode: PlayerMode,
  karaoke: KaraokeAvailability,
): PlayerMode | null => {
  if (mode === "karaoke") return "artwork";
  if (karaoke === "ready") return "karaoke";
  if (karaoke === "needsStems") return "settings";
  return null;
};
