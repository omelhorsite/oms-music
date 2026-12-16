/**
 * Pure popover placement (plano-uma-so-app 4.3, "Menus" row). Free of
 * react imports so the clamping rules are bun-testable: the anchored menu
 * must open AT the pointer but never bleed off any window edge - a
 * right-click near the bottom-right corner slides the card up and left
 * until it fits, which is exactly what every native context menu does.
 */
export interface PopoverAnchor {
  x: number;
  y: number;
}

export interface PopoverSize {
  width: number;
  height: number;
}

export interface PopoverWindow {
  width: number;
  height: number;
}

export interface PopoverPlacement {
  left: number;
  top: number;
}

export const POPOVER_MARGIN = 8;

/**
 * Which corner of the card sits at the anchor. The default ("below" /
 * "start") is the context-menu case: the anchor is the card's top-left. A
 * card opened from a button on a bottom bar wants "above" (anchor is the
 * card's bottom edge) and, for a button at the right end of that bar,
 * "end" (anchor is the card's right edge) so it grows towards the centre.
 */
export interface PopoverSide {
  vertical?: "below" | "above";
  horizontal?: "start" | "end";
}

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(value, max));

/**
 * Top-left corner for a popover of `size` anchored at `anchor`. The anchor
 * wins while there is room; the margin wins when there is not (a window
 * smaller than the popover pins it to the top-left margin rather than
 * producing negative coordinates).
 */
export const popoverPlacement = (
  anchor: PopoverAnchor,
  size: PopoverSize,
  window: PopoverWindow,
  margin: number = POPOVER_MARGIN,
  side: PopoverSide = {},
): PopoverPlacement => {
  const x = side.horizontal === "end" ? anchor.x - size.width : anchor.x;
  const y = side.vertical === "above" ? anchor.y - size.height : anchor.y;
  return {
    left: clamp(x, margin, Math.max(margin, window.width - size.width - margin)),
    top: clamp(y, margin, Math.max(margin, window.height - size.height - margin)),
  };
};

/** One placement for taps, secondary clicks and keyboard activation.
 * The unclipped pointer is the origin of the opening animation. */
export function menuFrame(
  anchor: PopoverAnchor | null,
  window: PopoverWindow,
  insets: { top: number; right: number; bottom: number; left: number },
  requested: PopoverSize,
  side?: PopoverSide,
) {
  const available = {
    width: window.width - insets.left - insets.right,
    height: window.height - insets.top - insets.bottom,
  };
  const width = Math.max(1, Math.min(requested.width, available.width - 2 * POPOVER_MARGIN));
  const height = Math.max(1, Math.min(requested.height, available.height - 2 * POPOVER_MARGIN));
  const x = anchor ? anchor.x - insets.left : (available.width - width) / 2;
  const y = anchor ? anchor.y - insets.top : (available.height - height) / 2;
  const { top, left } = popoverPlacement({ x, y }, { width, height }, available, POPOVER_MARGIN,
    side ?? {
      horizontal: x > available.width / 2 ? "end" : "start",
      vertical: y > available.height / 2 ? "above" : "below",
    });
  return {
    top: top + insets.top, left: left + insets.left, width, height,
    originX: anchor ? clamp(x - left, 0, width) - width / 2 : 0,
    originY: anchor ? clamp(y - top, 0, height) - height / 2 : 0,
  };
}
