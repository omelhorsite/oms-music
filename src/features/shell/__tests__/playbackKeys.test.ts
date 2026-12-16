import { describe, expect, test } from "bun:test";
import { bindPlaybackSpace } from "../playbackKeys";

// One focus target and the document capture listener. The second listener
// stands in for RN Web, which starts a press even on a cancelled keydown.
function setup(selector = "button") {
  const doc = Object.assign(new EventTarget(), { activeElement: null as object | null });
  let toggles = 0;
  let presses = 0;
  const target = {
    nodeType: 1,
    isContentEditable: selector === "editable",
    closest: (list: string) => list.split(", ").some((item) => selector.split("|").includes(item)) ? target : null,
  };
  const dispose = bindPlaybackSpace(doc as Document, () => { toggles++; });
  const key = (key = " ", props: Partial<KeyboardEvent> = {}) => {
    const event = new Event("keydown", { cancelable: true, bubbles: true });
    Object.defineProperty(event, "target", { value: target });
    Object.assign(event, { key, ...props });
    let stopped = false;
    event.stopPropagation = () => { stopped = true; };
    doc.dispatchEvent(event);
    if (!stopped && key === " ") presses++;
    return event.defaultPrevented;
  };
  return {
    key, dispose, target, doc,
    click: (element = target) => {
      const event = new Event("pointerdown");
      Object.defineProperty(event, "target", { value: element });
      doc.dispatchEvent(event);
    },
    focus: (element = target) => {
      doc.activeElement = element;
      const event = new Event("focusin");
      Object.defineProperty(event, "target", { value: element });
      doc.dispatchEvent(event);
    },
    counts: () => ({ toggles, presses }),
  };
}

describe("playback Space", () => {
  for (const selector of ["button", "[role=button]", "[tabindex='0']", "a[href]"]) {
    test(`Space after clicking ${selector} toggles once without activating it`, () => {
      const t = setup(selector);
      t.click();
      expect(t.key()).toBe(true);
      expect(t.key(" ", { repeat: true })).toBe(true);
      expect(t.counts()).toEqual({ toggles: 1, presses: 0 });
      expect(t.key("Enter")).toBe(false);
      expect(t.key("Spacebar")).toBe(true);
      expect(t.counts().toggles).toBe(2);
    });
  }

  test("background Space works without any prior click", () => {
    const t = setup("body");
    expect(t.key()).toBe(true);
    expect(t.counts().toggles).toBe(1);
  });

  test("WebKit retaining an earlier card's focus after clicking Next", () => {
    const t = setup("[tabindex='0']");
    t.focus();
    t.click(setup("button").target);
    expect(t.key()).toBe(true);
    t.key("Tab");
    expect(t.key()).toBe(false);
  });

  test("pointer dismissal restores focus without re-opening the dialog", () => {
    const t = setup();
    const close = setup("button|[role=dialog]").target;
    t.focus();
    t.focus(close);
    t.click(close);
    t.focus();
    expect(t.key()).toBe(true);
    t.focus(setup("button").target);
    t.focus();
    expect(t.key()).toBe(false);
  });

  test("Space on the seek slider pauses after Tab, arrows still belong to it", () => {
    const t = setup("[role=slider]|[tabindex='0']");
    t.key("Tab");
    t.focus();
    expect(t.key()).toBe(true);
    expect(t.key("ArrowRight")).toBe(false);
  });

  test("Tab preserves activation until a new pointer interaction", () => {
    const t = setup();
    expect(t.key()).toBe(false);
    t.key("Tab");
    expect(t.key()).toBe(false);
    t.click();
    expect(t.key()).toBe(true);
    t.key("Tab", { shiftKey: true });
    expect(t.key()).toBe(false);
    expect(t.counts().toggles).toBe(1);
  });

  test("typing, native controls, menus and modal dialogs own Space", () => {
    for (const selector of ["input", "select", "textarea", "editable", "[role=textbox]", "[role=menuitem]", "[role=switch]", "[role=dialog]"]) {
      const t = setup(selector);
      t.click();
      expect(t.key()).toBe(false);
      expect(t.counts().toggles).toBe(0);
    }
  });

  test("composition, modified keys and unmounted windows never toggle", () => {
    const t = setup();
    t.click();
    for (const props of [{ isComposing: true }, { keyCode: 229 }, { altKey: true }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }]) {
      expect(t.key(" ", props)).toBe(false);
    }
    t.dispose();
    expect(t.key()).toBe(false);
    expect(t.counts().toggles).toBe(0);
  });
});
