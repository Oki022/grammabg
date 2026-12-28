import { replacementOf } from "@/lib/document/changes";
import type { Change } from "@/lib/textDiff";

/** The text the user wants corrected, and the way to write it back where it came from. */
export interface Target {
  text: string;
  /** Where the panel opens. */
  rect: DOMRect;
  /** Missing on a page that can only be read. Answers whether the text really changed. */
  replace?: (result: string, changes: Change[]) => Promise<boolean>;
}

const TEXT_INPUTS = ["text", "search", ""];
/** What was written by others or is always the same is not corrected when a whole message is taken. */
const NOT_MINE = "blockquote, .gmail_quote, .gmail_signature, [contenteditable='false'], script, style, noscript, template";

const pause = () => new Promise((resolve) => setTimeout(resolve, 15));

const findActive = (): Element | null => {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
};

/** Types the text like a keyboard would, so that the page notices it and Ctrl+Z takes it back. */
const type = (text: string) => (text ? document.execCommand("insertText", false, text) : document.execCommand("delete"));

/** Spaces and empty lines around the text stay as they are. */
const trim = (text: string, start: number, end: number): [number, number] => {
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  return [start, end];
};

const targetOfInput = (field: HTMLInputElement | HTMLTextAreaElement): Target => {
  const [from, to] = [field.selectionStart ?? 0, field.selectionEnd ?? 0];
  const [start, end] = trim(field.value, ...(from === to ? [0, field.value.length] : [from, to]) as [number, number]);
  const text = field.value.slice(start, end);
  return {
    text,
    rect: field.getBoundingClientRect(),
    replace: field.readOnly || field.disabled ? undefined : async (result) => {
      if (field.value.slice(start, end) !== text) return false;
      const expected = field.value.slice(0, start) + result + field.value.slice(end);
      field.focus();
      field.setSelectionRange(start, end);
      type(result);
      if (field.value !== expected) {
        field.setRangeText(result, start, end, "end");
        field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: result }));
      }
      await pause();
      return field.value === expected;
    },
  };
};

interface ReadText {
  text: string;
  /** For every sign the place it stands at. Null for a line break between two blocks. */
  places: ({ node: Text; offset: number } | null)[];
}

const isBlock = (element: Element) => !/^(inline|contents|none)/.test(getComputedStyle(element).display);

/** Reads the visible text under an element, with a line break for every block, the way the user sees it. */
const readElement = (root: Element, skipOthers: boolean): ReadText => {
  let text = "";
  const places: ReadText["places"] = [];
  const breakLine = () => {
    if (!text || text.endsWith("\n")) return;
    text += "\n";
    places.push(null);
  };
  const walk = (node: Node) => {
    if (node instanceof Text) {
      const keepsLines = /^(pre|break-spaces)/.test(node.parentElement ? getComputedStyle(node.parentElement).whiteSpace : "");
      [...node.data].reduce((offset, sign) => {
        text += sign === "\u00a0" || (!keepsLines && /[\n\t]/.test(sign)) ? " " : sign;
        for (let i = 0; i < sign.length; i++) places.push({ node, offset: offset + i });
        return offset + sign.length;
      }, 0);
      return;
    }
    if (!(node instanceof Element)) return;
    if (node.tagName === "BR") { breakLine(); return; }
    if (node !== root && (node.matches(skipOthers ? NOT_MINE : "script, style, noscript, template") || getComputedStyle(node).display === "none")) return;
    const block = node !== root && isBlock(node);
    if (block) breakLine();
    node.childNodes.forEach(walk);
    if (block) breakLine();
  };
  walk(root);
  return { text, places };
};

/** The part of the read text that a range covers. */
const partOf = ({ places }: ReadText, range: Range): [number, number] => {
  let [start, end] = [-1, -1];
  places.forEach((place, i) => {
    if (!place) return;
    if (range.comparePoint(place.node, place.offset) !== 0 || range.comparePoint(place.node, place.offset + 1) !== 0) return;
    if (start < 0) start = i;
    end = i + 1;
  });
  return [start, end];
};

const selectPart = ({ places }: ReadText, start: number, end: number): boolean => {
  const first = places[start < end ? start : start - 1] ?? places[start];
  const last = places[end - 1] ?? first;
  if (!first || !last) return false;
  const range = document.createRange();
  range.setStart(first.node, start < end ? first.offset : first.offset + (places[start - 1] ? 1 : 0));
  range.setEnd(last.node, start < end ? last.offset + 1 : range.startOffset);
  const selection = getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
};

const targetOfEditable = (editable: HTMLElement): Target | null => {
  const selection = getSelection();
  const range = selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0) : null;
  const skipOthers = !range;
  const read = readElement(editable, skipOthers);
  let [start, end] = range ? partOf(read, range) : [0, read.text.length];
  if (start < 0) return null;
  [start, end] = trim(read.text, start, end);
  const text = read.text.slice(start, end);
  const content = document.createRange();
  content.selectNodeContents(editable);
  const rect = (range ?? content).getBoundingClientRect();

  const replace = async (result: string, changes: Change[]) => {
    editable.focus();
    const write = async (from: number, to: number, expected: string, next: string) => {
      // Editors often rebuild their content after every change, so the places are read again each time.
      const now = readElement(editable, skipOthers);
      if (now.text.slice(from, to) !== expected || !selectPart(now, from, to)) return false;
      await pause();
      type(next);
      await pause();
      return true;
    };
    if (readElement(editable, skipOthers).text.slice(start, end) !== text) return false;
    if (!changes.length) await write(start, end, text, result);
    // Word by word from the last to the first, so that bold words and links stay as they are.
    for (const change of [...changes].reverse()) {
      const { original, corrected } = change;
      const [from, to] = [start + change.start, start + change.end];
      const isOnlyLonger = from < to && corrected.startsWith(original) && text.slice(change.start, change.end) === original;
      const written = isOnlyLonger
        ? await write(to, to, "", corrected.slice(original.length))
        : await write(from, to, text.slice(change.start, change.end), replacementOf({ ...change, block: 0 }));
      if (!written) return false;
    }
    const flat = (value: string) => value.replace(/\s+/g, " ").trim();
    return flat(readElement(editable, skipOthers).text.slice(start)).startsWith(flat(result));
  };
  return { text, rect, replace };
};

export const findTarget = (): Target | null => {
  const active = findActive();
  if (active instanceof HTMLTextAreaElement || (active instanceof HTMLInputElement && TEXT_INPUTS.includes(active.type))) return targetOfInput(active);
  if (active instanceof HTMLElement && active.isContentEditable) {
    let editable = active;
    while (editable.parentElement?.isContentEditable) editable = editable.parentElement;
    return targetOfEditable(editable);
  }
  // Never touch a password or a number.
  if (active instanceof HTMLInputElement) return null;
  const selection = getSelection();
  const text = selection?.toString().trim();
  return text ? { text, rect: selection!.getRangeAt(0).getBoundingClientRect() } : null;
};
