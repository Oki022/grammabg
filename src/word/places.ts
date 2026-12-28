import { replacementOf, type DocumentChange } from "@/lib/document/changes";

/**
 * Word has no positions inside a paragraph, it can only search for text. So every place is described as
 * "the second «на» of four", and it counts as found only when Word sees the same four.
 */
export interface Place {
  text: string;
  index: number;
  count: number;
}

export const placeOf = (paragraph: string, start: number, end: number): Place | null => {
  const text = paragraph.slice(start, end);
  // Word cannot search for more than 255 signs.
  if (!text.trim() || text.length > 200) return null;
  let index = -1;
  let count = 0;
  for (let at = paragraph.indexOf(text); at >= 0; at = paragraph.indexOf(text, at + text.length)) {
    if (at === start) index = count;
    count++;
  }
  return index < 0 ? null : { text, index, count };
};

export interface Edit {
  place: Place;
  text: string;
  how: "Replace" | "Start" | "End";
}

/** How a correction is written with the fewest changed letters: a missing comma is only added, the word stays. */
export const editFor = (paragraph: string, change: DocumentChange): Edit | null => {
  const { start, end, original, corrected } = change;
  const edit = (from: number, to: number, how: Edit["how"], text: string): Edit | null => {
    const place = placeOf(paragraph, from, to);
    return place && { place, how, text };
  };
  if (start === end) {
    const added = replacementOf(change);
    if (start > 0) {
      const before = paragraph.slice(0, start).match(/\S+\s*$/);
      return before && edit(before.index!, before.index! + before[0].trimEnd().length, "End", added.trimEnd());
    }
    const after = paragraph.match(/\S+/);
    return after && edit(after.index!, after.index! + after[0].length, "Start", added);
  }
  if (corrected.startsWith(original)) return edit(start, end, "End", corrected.slice(original.length));
  if (corrected.endsWith(original)) return edit(start, end, "Start", corrected.slice(0, -original.length));
  return edit(start, end, "Replace", corrected);
};

/** The paragraph after some of its corrections were written, and where the others stand in it now. */
export const paragraphNow = (paragraph: string, written: DocumentChange[]) => {
  const sorted = [...written].sort((a, b) => a.start - b.start || a.id - b.id);
  let text = "";
  let at = 0;
  for (const change of sorted) {
    text += paragraph.slice(at, change.start) + replacementOf(change);
    at = change.end;
  }
  text += paragraph.slice(at);
  const move = (position: number) =>
    sorted.reduce((moved, change) => (change.end <= position ? moved + replacementOf(change).length - (change.end - change.start) : moved), position);
  return { text, move };
};
