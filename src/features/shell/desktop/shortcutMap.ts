/** Desktop commands. Space is handled separately across all web widths.
 * Match panel chords by physical code (Option can produce symbols on macOS)
 * and punctuation by character (on PT keyboards / needs Shift+7).
 */
export type ShortcutAction =
  | "nextTrack"
  | "previousTrack"
  | "seekForward"
  | "seekBackward"
  | "volumeUp"
  | "volumeDown"
  | "toggleMute"
  | "focusSearch"
  | "toggleQueuePanel"
  | "toggleNowPlayingPanel"
  | "toggleSidebar"
  | "toggleShortcutsOverlay";

/** A keydown, reduced to what matching needs (built by DesktopShortcuts). */
export interface ShortcutStroke {
  key: string;
  code: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  /** Focus sits in an input/textarea/select/contenteditable. */
  onEditable: boolean;
  /** Arrow navigation belongs to the focused widget (e.g. tab, slider). */
  ownsArrows: boolean;
}

/** Volume step per Cmd/Ctrl+Up/Down press (0..1 scale). */
export const VOLUME_STEP = 0.1;
/** Salto por seta nua Esquerda/Direita, o mesmo do /music antigo. */
export const SEEK_STEP_S = 5;

export const matchShortcut = (stroke: ShortcutStroke): ShortcutAction | null => {
  const primary = stroke.metaKey || stroke.ctrlKey;

  if (primary && !stroke.altKey) {
    // These two work even from inside an input: K moves focus to ANOTHER
    // input and / opens an overlay - neither fights the typing.
    if (stroke.key === "/" || stroke.key === "?") return "toggleShortcutsOverlay";
    if (stroke.shiftKey) return null;
    if (stroke.key === "k" || stroke.key === "K") return "focusSearch";
    if (stroke.onEditable) return null;
    if (stroke.key === "ArrowRight") return "nextTrack";
    if (stroke.key === "ArrowLeft") return "previousTrack";
    if (stroke.key === "ArrowUp") return "volumeUp";
    if (stroke.key === "ArrowDown") return "volumeDown";
    return null;
  }

  if (stroke.onEditable) return null;
  if (stroke.altKey && stroke.shiftKey && !primary) {
    if (stroke.code === "KeyQ") return "toggleQueuePanel";
    if (stroke.code === "KeyR") return "toggleNowPlayingPanel";
    if (stroke.code === "KeyL") return "toggleSidebar";
    return null;
  }

  if (primary || stroke.altKey) return null;

  // "/" nu salta para a pesquisa (como no resto da web). Com ou sem Shift:
  // no teclado PT o "/" e Shift+7.
  if (stroke.key === "/") return "focusSearch";

  if (stroke.key === "?") return "toggleShortcutsOverlay";
  if (!stroke.shiftKey && !stroke.ownsArrows) {
    if (stroke.key === "ArrowRight") return "seekForward";
    if (stroke.key === "ArrowLeft") return "seekBackward";
    if (stroke.key === "ArrowUp") return "volumeUp";
    if (stroke.key === "ArrowDown") return "volumeDown";
  }
  if (!stroke.shiftKey && stroke.code === "KeyM") return "toggleMute";
  return null;
};
