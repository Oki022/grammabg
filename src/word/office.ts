/// <reference types="office-js" />
import type { TableCell } from "@/lib/document/checks";
import type { DocumentChange } from "@/lib/document/changes";
import { editFor, placeOf, type Place } from "./places";

/** Everything that talks to Word. The rest of the pane only knows paragraphs of text. */

const OFFICE_JS = "https://appsforoffice.microsoft.com/lib/1/hosted/office.js";

/** Whether the pane runs inside a Word that is new enough. */
export const startOffice = async (): Promise<boolean> => {
  if (!window.Office) {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = OFFICE_JS;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Office.js did not load."));
      document.head.append(script);
    });
  }
  const { host } = await Office.onReady();
  if (host !== Office.HostType.Word) return false;
  document.documentElement.classList.toggle("dark", !!Office.context.officeTheme?.isDarkTheme);
  return Office.context.requirements.isSetSupported("WordApi", "1.4");
};

export const openInBrowser = (url: string) => {
  if (window.Office?.context?.requirements?.isSetSupported("OpenBrowserWindowApi", "1.1")) Office.context.ui.openBrowserWindow(url);
  else window.open(url, "_blank", "noopener");
};

export interface OpenedText {
  blocks: string[];
  tables: TableCell[][][];
  paragraphs: Word.Paragraph[];
}

/** Line breaks, pictures and note numbers come as control characters. They keep their place as a space. */
// eslint-disable-next-line no-control-regex
const clean = (text: string) => text.replace(/\r?\n$/, "").replace(/[\u0000-\u001f\ufffc]/g, " ");

/** Reads the document, or the paragraphs that are selected. Text that is deleted with tracked changes is left out. */
export const readText = (onlySelected: boolean): Promise<OpenedText> =>
  Word.run(async (context) => {
    const source = onlySelected ? context.document.getSelection() : context.document.body;
    const { paragraphs } = source;
    paragraphs.load("items/tableNestingLevel");
    await context.sync();
    const { items } = paragraphs;
    const texts = items.map((paragraph) => paragraph.getReviewedText("Current"));
    const cells = items.map((paragraph) => {
      if (paragraph.tableNestingLevel !== 1) return null;
      const cell = paragraph.parentTableCellOrNullObject;
      cell.load("rowIndex,cellIndex");
      return cell;
    });
    // The paragraphs stay known to Word after this run, so that the corrections find them again.
    items.forEach((paragraph) => context.trackedObjects.add(paragraph));
    await context.sync();

    const tables: TableCell[][][] = [];
    let last = { row: Infinity, cell: Infinity };
    let isInside = false;
    cells.forEach((cell, block) => {
      if (!cell || cell.isNullObject) { isInside = false; return; }
      const { rowIndex: row, cellIndex } = cell;
      if (!isInside || row < last.row) tables.push([]);
      const table = tables[tables.length - 1];
      const own = (table[row] ??= []);
      const text = clean(texts[block].value);
      if (own[cellIndex]) own[cellIndex].text += `\n${text}`;
      else own[cellIndex] = { text, block };
      isInside = true;
      last = { row, cell: cellIndex };
    });
    return {
      blocks: texts.map((text) => clean(text.value)),
      tables: tables.map((rows) => rows.filter(Boolean).map((row) => row.filter(Boolean))),
      paragraphs: items,
    };
  });

/** Lets Word forget paragraphs. Every remembered one makes typing a little slower. */
export const forget = async (paragraphs: Word.Paragraph[]) => {
  if (!paragraphs.length) return;
  await Word.run(paragraphs, async (context) => {
    paragraphs.forEach((paragraph) => context.trackedObjects.remove(paragraph));
    await context.sync();
  }).catch(() => undefined);
};

/** Finds places in the current text. Null where the user has changed something in the meantime. */
const findPlaces = async (
  context: Word.RequestContext,
  wanted: { paragraph: Word.Paragraph; place: Place | null }[],
): Promise<(Word.Range | null)[]> => {
  const searches = wanted.map(({ paragraph, place }) => {
    if (!place) return null;
    const found = paragraph.search(place.text.replace(/\^/g, "^^"), { matchCase: true });
    found.load("items");
    return found;
  });
  await context.sync();
  const read = searches.map((found) => found?.items.map((range) => ({ range, text: range.getReviewedText("Current") })) ?? []);
  await context.sync();
  return wanted.map(({ place }, i) => {
    // Word also finds deleted text and takes „ and " for the same sign.
    const same = read[i].filter(({ text }) => place && clean(text.value) === place.text);
    return place && same.length === place.count ? same[place.index].range : null;
  });
};

export interface PlacedChange {
  change: DocumentChange;
  paragraph: Word.Paragraph;
  /** The paragraph as it should be now, and the correction at its place in it. */
  text: string;
}

/** Writes corrections into the document and answers which of them were written. */
export const writeChanges = (placed: PlacedChange[], tracked: boolean): Promise<number[]> =>
  Word.run(placed.map(({ paragraph }) => paragraph), async (context) => {
    const edits = placed.map(({ change, text }) => editFor(text, change));
    const { document } = context;
    document.load("changeTrackingMode");
    const ranges = await findPlaces(context, placed.map(({ paragraph }, i) => ({ paragraph, place: edits[i]?.place ?? null })));
    const before = document.changeTrackingMode;
    document.changeTrackingMode = tracked ? "TrackAll" : "Off";
    const written: number[] = [];
    ranges.forEach((range, i) => {
      const edit = edits[i];
      if (!range || !edit) return;
      if (edit.how === "Replace" && !edit.text) range.delete();
      else range.insertText(edit.text, edit.how);
      written.push(placed[i].change.id);
    });
    try {
      await context.sync();
    } finally {
      document.changeTrackingMode = before;
      await context.sync();
    }
    return written;
  });

/** Selects a place in the document, so that the user sees it. */
export const showPlace = (paragraph: Word.Paragraph, text: string, start: number, end: number): Promise<void> =>
  Word.run(paragraph, async (context) => {
    // An added word has no place yet, so the word before it is shown.
    const from = start < end ? start : text.slice(0, start).trimEnd().lastIndexOf(" ") + 1;
    const [range] = await findPlaces(context, [{ paragraph, place: placeOf(text, from, Math.max(end, from + text.slice(from).search(/\s|$/))) }]);
    (range ?? paragraph).select();
    await context.sync();
  });
