import type { DocumentChange } from "./changes";
import { WEEKDAYS, type CheckReport, type Finding, type TableCell } from "./checks";
import { checkOpenDocument, type OpenDocument } from "./open";

/**
 * What the user writes in a place that the checks have marked. Only such places can be written in:
 * this is a corrector and not a word processor.
 *
 * An edit is a change like any other, so it goes into the Word file and onto the PDF in the same way.
 * Its places are those of the text as it was opened, whatever was written before.
 */

/** Edits are counted from here, so that their numbers never meet those of the corrections. */
const FIRST_ID = 40000;
/** How much longer than the old text the new one may be. */
const EXTRA_LENGTH = 16;

export type Place = Pick<Finding, "block" | "start" | "end">;

export const isEdit = ({ id }: Pick<DocumentChange, "id">) => id >= FIRST_ID;
export const maxLength = (place: Place) => place.end - place.start + EXTRA_LENGTH;

export const overlaps = (a: Place, b: Place) => a.block === b.block && a.start < b.end && b.start < a.end;
const inOrder = (a: Place, b: Place) => a.block - b.block || a.start - b.start;

/** The corrections together with the edits. Where both want the same place, the user has the last word. */
export const withEdits = (changes: DocumentChange[], edits: DocumentChange[]): DocumentChange[] =>
  edits.length ? [...changes.filter((change) => !edits.some((edit) => overlaps(change, edit))), ...edits].sort(inOrder) : changes;

/** The place to write in. When a part of it was already written anew, the whole piece is taken. */
export const placeOf = (place: Place, edits: DocumentChange[]): Place => {
  const own = edits.filter((edit) => overlaps(edit, place));
  return {
    block: place.block,
    start: Math.min(place.start, ...own.map((edit) => edit.start)),
    end: Math.max(place.end, ...own.map((edit) => edit.end)),
  };
};

const write = (text: string, edits: DocumentChange[], from = 0, to = text.length) => {
  let out = "";
  let at = from;
  for (const edit of [...edits].sort(inOrder)) {
    out += text.slice(at, edit.start) + edit.corrected;
    at = edit.end;
  }
  return out + text.slice(at, to);
};

/** What stands in the place now. */
export const textAt = (blocks: string[], place: Place, edits: DocumentChange[]) =>
  write(blocks[place.block], edits.filter((edit) => overlaps(edit, place)), place.start, place.end);

/** Writes in a place. The old text puts everything back. */
export const writeAt = (blocks: string[], place: Place, text: string, edits: DocumentChange[]): DocumentChange[] => {
  const others = edits.filter((edit) => !overlaps(edit, place));
  const original = blocks[place.block].slice(place.start, place.end);
  const corrected = text.replace(/\s+/g, " ").trim();
  if (!corrected || corrected === original) return others;
  const id = Math.max(FIRST_ID - 1, ...edits.map((edit) => edit.id)) + 1;
  const { block, start, end } = place;
  return [...others, { id, kind: "word" as const, block, start, end, original, corrected }].sort(inOrder);
};

/** The text and the tables as they read with the edits. */
export const applyEdits = (blocks: string[], tables: TableCell[][][], edits: DocumentChange[]) => {
  const next = [...blocks];
  for (const block of new Set(edits.map((edit) => edit.block))) next[block] = write(blocks[block], edits.filter((edit) => edit.block === block));
  const cell = (old: TableCell): TableCell =>
    old.block < 0 || next[old.block] === blocks[old.block] ? old : { ...old, text: old.text.replace(blocks[old.block].trim(), () => next[old.block].trim()) };
  return { blocks: next, tables: tables.map((table) => table.map((row) => row.map(cell))) };
};

/** Leads from a place in the edited text back to the text as it was opened. */
export const toOpened = <T extends Place>(place: T, edits: DocumentChange[]): T => {
  const own = edits.filter((edit) => edit.block === place.block).sort(inOrder);
  const back = (at: number, isEnd: boolean) => {
    let shift = 0;
    for (const { start, end, corrected } of own) {
      const from = start + shift;
      const to = from + corrected.length;
      if (isEnd ? at <= from : at < from) break;
      if (isEnd ? at <= to : at < to) return isEnd ? end : start;
      shift += corrected.length - (end - start);
    }
    return at - shift;
  };
  return { ...place, start: back(place.start, false), end: back(place.end, true) };
};

export type Verdict =
  | { state: "right" }
  | { state: "wrong"; finding: Finding }
  /** It can no longer be checked: the IBAN is not an IBAN any more, the date is not a date. */
  | { state: "unreadable" };

/** Checks a text before it is written. */
export const judge = (doc: OpenDocument, place: Place, text: string, edits: DocumentChange[]): Verdict => {
  const { checked: before } = checkOpenDocument(doc);
  const { checked, findings } = checkOpenDocument(doc, writeAt(doc.file.blocks, place, text, edits));
  const isLost = (Object.keys(before) as (keyof CheckReport["checked"])[]).some((what) => checked[what] < before[what]);
  if (!text.trim() || isLost) return { state: "unreadable" };
  const finding = findings.find((other) => overlaps(other, place));
  return finding ? { state: "wrong", finding } : { state: "right" };
};

const NUMBER = /\d(?:[\d \u00a0.,]*\d)?/g;

/** The right text, where it can be calculated. The user still decides whether it is written. */
export const suggestionFor = ({ kind, text, expected }: Finding): string | null => {
  if (!expected) return null;
  if (kind === "weekday") {
    return text.replace(new RegExp(WEEKDAYS.join("|"), "i"), (day) => (day[0] === day[0].toUpperCase() ? expected[0].toUpperCase() + expected.slice(1) : expected));
  }
  if (kind !== "sum" && kind !== "vat" && kind !== "product" && kind !== "euro") return null;
  const last = [...text.matchAll(NUMBER)].pop();
  const number = expected.match(NUMBER)?.[0];
  return last && number ? text.slice(0, last.index) + number + text.slice(last.index + last[0].length) : null;
};
