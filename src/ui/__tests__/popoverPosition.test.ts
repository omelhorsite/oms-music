/**
 * Locks the context-menu placement rules (plano-uma-so-app 4.3, Menus row):
 * open AT the pointer when there is room, slide inside the margin when
 * there is not, and never emit negative coordinates even in a window
 * smaller than the popover itself.
 */
import { describe, expect, test } from "bun:test";
import { menuFrame, popoverPlacement, POPOVER_MARGIN } from "../popoverPosition";

const WINDOW = { width: 1440, height: 900 };
const SIZE = { width: 300, height: 400 };

describe("popoverPlacement", () => {
  test("anchor wins while the card fits", () => {
    expect(popoverPlacement({ x: 200, y: 150 }, SIZE, WINDOW)).toEqual({
      left: 200,
      top: 150,
    });
  });

  test("right/bottom edges push the card back inside the margin", () => {
    const placed = popoverPlacement({ x: 1400, y: 880 }, SIZE, WINDOW);
    expect(placed.left).toBe(WINDOW.width - SIZE.width - POPOVER_MARGIN);
    expect(placed.top).toBe(WINDOW.height - SIZE.height - POPOVER_MARGIN);
  });

  test("anchors left of / above the margin clamp to the margin", () => {
    expect(popoverPlacement({ x: 0, y: -20 }, SIZE, WINDOW)).toEqual({
      left: POPOVER_MARGIN,
      top: POPOVER_MARGIN,
    });
  });

  test("a window smaller than the card pins to the margin, never negative", () => {
    const placed = popoverPlacement({ x: 100, y: 100 }, SIZE, { width: 200, height: 200 });
    expect(placed).toEqual({ left: POPOVER_MARGIN, top: POPOVER_MARGIN });
  });

  test("above/end puts the anchor at the card's bottom-right corner", () => {
    expect(
      popoverPlacement({ x: 1000, y: 800 }, SIZE, WINDOW, POPOVER_MARGIN, {
        vertical: "above",
        horizontal: "end",
      }),
    ).toEqual({ left: 1000 - SIZE.width, top: 800 - SIZE.height });
  });

  test("above still clamps when the anchor is too close to the top", () => {
    const placed = popoverPlacement({ x: 100, y: 50 }, SIZE, WINDOW, POPOVER_MARGIN, {
      vertical: "above",
    });
    expect(placed).toEqual({ left: 100, top: POPOVER_MARGIN });
  });
});

describe("menuFrame", () => {
  const safe = { left: 0, top: 59, right: 0, bottom: 34 };
  test("opens inward at the touch and clears the home indicator", () => {
    const frame = menuFrame({ x: 380, y: 840 }, { width: 390, height: 844 }, safe, SIZE);
    expect(frame).toEqual({ width: 300, height: 400, left: 80, top: 402, originX: 150, originY: 200 });
  });
  test("centres a keyboard menu and fits landscape and small phone screens", () => {
    const frame = menuFrame(null, { width: 280, height: 320 }, safe, SIZE);
    expect(frame).toEqual({ width: 264, height: 211, left: 8, top: 67, originX: 0, originY: 0 });
    const wide = menuFrame({ x: 6, y: 4 }, { width: 800, height: 360 }, { ...safe, left: 52 }, SIZE);
    expect(wide.left).toBe(60);
    expect(wide.top).toBe(67);
  });
});
