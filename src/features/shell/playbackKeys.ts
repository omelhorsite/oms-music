/** DOM only. A pointer leaves incidental focus, Tab deliberately selects a control. */
const editor = "input, textarea, select, [role=textbox], [role=searchbox], [role=combobox], [role=spinbutton]";
const activationTarget = "button, a[href], [role=button], [role=tab], [role=link], [tabindex='0']";
const localKeys = [
  "dialog, [aria-modal=true], [role=dialog], [role=alertdialog]",
  "[role=menu], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio]",
  "[role=listbox], [role=option], [role=tree], [role=grid]",
  "summary, audio, video",
].join(", ");

export const isEditing = (target: Element | null): boolean =>
  !!target && (("isContentEditable" in target && target.isContentEditable === true) || !!target.closest(editor));

export const ownsKeys = (target: Element | null): boolean => !!target?.closest(localKeys);

export const ignoreKey = (event: KeyboardEvent): boolean =>
  event.defaultPrevented || event.isComposing || event.keyCode === 229;

const isSpace = (key: string): boolean => key === " " || key === "Spacebar";

/**
 * Capture before React Native Web arms an onPress on keydown (fired on
 * keyup), and before a card can start a different queue. Never blur focus.
 */
export function bindPlaybackSpace(doc: Document, toggle: () => void): () => void {
  let clicked: Element | null = null;
  let retained: Element | null = null;
  let restoring = false;
  const control = (event: Event) => {
    const node = event.target as Element | null;
    return node?.nodeType === 1 ? node.closest(activationTarget) : null;
  };
  const pointer = (event: PointerEvent) => {
    // WebKit can leave the previous card focused after clicking a button.
    retained = doc.activeElement;
    clicked = control(event);
    restoring = ownsKeys(event.target as Element);
  };
  const focus = (event: FocusEvent) => {
    const target = event.target as Element;
    if (ownsKeys(target)) return;
    // A pointer dismissal returns focus to the opener of the menu/dialog.
    if (restoring) clicked = control(event);
    restoring = false;
    retained = null;
    if (clicked !== target) clicked = null;
  };
  const keydown = (event: KeyboardEvent) => {
    if (ignoreKey(event)) return;
    if (event.key === "Tab") {
      clicked = retained = null;
      restoring = false;
    }
    if (!isSpace(event.key) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

    const element = event.target as Element | null;
    const target = element?.nodeType === 1 ? element : null;
    if (isEditing(target) || ownsKeys(target)) return;
    if (target?.closest("[role=checkbox], [role=radio], [role=switch]")) return;
    if (target !== clicked && target !== retained && !target?.closest("[role=slider]") && control(event)) return;

    // Repeats must be consumed too, or holding Space scrolls/clicks again.
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) toggle();
  };
  doc.addEventListener("pointerdown", pointer, true);
  doc.addEventListener("focusin", focus, true);
  doc.addEventListener("keydown", keydown, true);
  return () => {
    doc.removeEventListener("pointerdown", pointer, true);
    doc.removeEventListener("focusin", focus, true);
    doc.removeEventListener("keydown", keydown, true);
  };
}
