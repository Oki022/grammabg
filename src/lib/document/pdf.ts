import type { PDFDocument } from "@cantoo/pdf-lib";
import regularFontUrl from "@/assets/fonts/NotoSans-Cyrillic.ttf?url";
import fontUrl from "@/assets/fonts/NotoSans-SemiBold-Cyrillic.ttf?url";
import { applyChanges, replacementOf, type DocumentChange } from "./changes";
import type { TableCell } from "./checks";
import type { SpareFont, TextEdit } from "./pdfText";
import type { ScannedWord } from "./scan";

/**
 * Reads a PDF and gives it back corrected. Either the words are changed in the text itself (see pdfText.ts), or the
 * corrections are written on the pages, the way a teacher marks a paper: the wrong word is underlined and the
 * right one stands above it.
 */

type PdfSource = Awaited<ReturnType<typeof import("pdfjs-dist")["getDocument"]>["promise"]>;

/** Neither the file nor the pictures in it hold text that can be read. */
export class UnreadableError extends Error {}

/** Reading a picture takes a few seconds a page, so a thick scan is read only up to here. */
export const MAX_SCANNED_PAGES = 30;

/** A place on a page, in PDF units, measured from the bottom left corner. */
export interface PdfBox {
  page: number;
  x: number;
  y: number;
  width: number;
  size: number;
}

/** A correction as it is written on the page. */
export interface PdfNote {
  id: number;
  page: number;
  /** The wrong words. For an added word it is the place where it is missing. */
  boxes: PdfBox[];
  text: string;
  x: number;
  y: number;
  size: number;
  /** Lines that stand close together leave no room above the word, so the note goes to the margin. */
  place: "above" | "inline" | "margin" | "none";
}

interface Item {
  page: number;
  text: string;
  x: number;
  y: number;
  width: number;
  size: number;
  family: string;
  /** Only for text that was read from a picture, from 0 to 100. */
  confidence?: number;
}

/** Where a letter of the text comes from. Spaces added between two pieces have no place on the page. */
interface Place {
  item: number;
  at: number;
}

interface Segment {
  text: string;
  places: (Place | null)[];
  page: number;
  x: number;
  right: number;
  y: number;
  size: number;
  /** Stands beside other pieces on the same height, as the cells of a table do. */
  cell?: boolean;
}

const RED: [number, number, number] = [0.82, 0.18, 0.16];
const GREEN: [number, number, number] = [0.07, 0.46, 0.28];
/** The size of the written correction compared to the text below it. */
export const NOTE_SCALE = 0.7;

const measure = (() => {
  let context: CanvasRenderingContext2D | null = null;
  return (text: string, family: string) => {
    context ??= document.createElement("canvas").getContext("2d")!;
    context.font = `100px ${family}`;
    return context.measureText(text).width;
  };
})();

export class PdfFile {
  private constructor(
    private readonly data: Uint8Array,
    private readonly source: PdfSource,
    private readonly items: Item[],
    private readonly places: (Place | null)[][],
    readonly pageSizes: { width: number; height: number }[],
    readonly blocks: string[],
    /** Rows that stand beside each other, for checking the sums. */
    readonly tables: TableCell[][][],
    /** The pages that are pictures and were read from them. */
    readonly scannedPages: ReadonlySet<number>,
    /** Pictures that were left out, because there were too many. */
    readonly unreadPages: number,
    private readonly clear: number,
  ) {}

  get pageCount() {
    return this.source.numPages;
  }

  static async open(data: ArrayBuffer, onProgress?: (page: number, total: number) => void): Promise<PdfFile> {
    const [pdfjs, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const bytes = new Uint8Array(data);
    // pdfjs takes over the array it is given, so it gets a copy.
    const source = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;

    const found: Item[][] = [];
    const pageSizes: { width: number; height: number }[] = [];
    let hasTurnedScan = false;
    for (let page = 1; page <= source.numPages; page++) {
      const proxy = await source.getPage(page);
      const { width, height } = proxy.getViewport({ scale: 1 });
      pageSizes.push({ width, height });
      const content = await proxy.getTextContent();
      const own = readItems(content, page);
      found.push(own);
      if (proxy.rotate && !content.items.some((raw) => "str" in raw && raw.str.trim())) hasTurnedScan = true;
    }

    const pictures = found.flatMap((own, i) => (own.length ? [] : [i + 1]));
    const scans = pictures.slice(0, MAX_SCANNED_PAGES);
    if (scans.length) {
      const canvases = async (index: number) => drawForReading(await source.getPage(scans[index]));
      if (hasTurnedScan) {
        // Notes could not stand upright on a page that is stored sideways, so its picture is put on a new one.
        const { picturesToPdf } = await import("./pictures");
        const pages = await Promise.all(found.map(async (_, i) => drawForReading(await source.getPage(i + 1))));
        source.loadingTask.destroy();
        return PdfFile.open(await picturesToPdf(pages), onProgress);
      }
      const { readScans } = await import("./scan");
      onProgress?.(1, scans.length);
      const words = await readScans(scans.length, canvases, (done) => onProgress?.(Math.min(done + 1, scans.length), scans.length));
      for (const [i, page] of scans.entries()) found[page - 1].push(...(await placeOnPage(await source.getPage(page), words[i], page)));
    }

    const items: Item[] = [];
    const segments: Segment[] = [];
    for (const own of found) segments.push(...toSegments(own, items));

    const letters = segments.map((s) => s.text).join("").replace(/\s/g, "");
    if (letters.length < 3 || !/\p{L}/u.test(letters)) throw new UnreadableError();

    const joined = joinLines(segments);
    return new PdfFile(bytes, source, items, joined.map((s) => s.places), pageSizes, joined.map((s) => s.text), findTables(joined), new Set(scans), pictures.length - scans.length, scans.length ? (await import("./scan")).CLEAR : 0);
  }

  /** Whether a piece of text was read from a picture and one of its words may be read wrong. */
  isUnclear(block: number, start: number, end: number): boolean {
    const places = this.places[block].slice(Math.max(0, start - 1), Math.max(end, start + 1));
    return places.some((place) => place && (this.items[place.item].confidence ?? 100) < this.clear);
  }

  isScanned(block: number): boolean {
    const place = this.places[block].find(Boolean);
    return !!place && this.scannedPages.has(this.items[place.item].page);
  }

  /** The boxes of a piece of text. There are several when it runs over two lines. */
  boxes(block: number, start: number, end: number): PdfBox[] {
    const out: PdfBox[] = [];
    const places = this.places[block].slice(start, Math.max(end, start + 1));
    let i = 0;
    while (i < places.length) {
      const first = places[i];
      if (!first) { i++; continue; }
      let last = first;
      while (i + 1 < places.length && places[i + 1]?.item === first.item) last = places[++i]!;
      i++;
      const item = this.items[first.item];
      const scale = item.width / (measure(item.text, item.family) || 1);
      const x = item.x + measure(item.text.slice(0, first.at), item.family) * scale;
      const width = start === end ? 0 : measure(item.text.slice(first.at, last.at + 1), item.family) * scale;
      const previous = out[out.length - 1];
      if (previous && previous.page === item.page && Math.abs(previous.y - item.y) < item.size * 0.4 && x - (previous.x + previous.width) < item.size) {
        previous.width = x + width - previous.x;
      } else out.push({ page: item.page, x, y: item.y, width, size: item.size });
    }
    return out;
  }

  /** Decides for every correction where it is written. */
  notes(changes: DocumentChange[]): PdfNote[] {
    const edges = this.pageSizes.map((size, i) => {
      const own = this.items.filter((item) => item.page === i + 1);
      return { left: Math.min(size.width, ...own.map((item) => item.x)), right: Math.max(0, ...own.map((item) => item.x + item.width)) };
    });
    /** How far each row of notes already reaches into its margin. */
    const used = new Map<string, number>();

    return changes.flatMap((change): PdfNote[] => {
      const boxes = this.boxes(change.block, change.start, change.end);
      if (!boxes.length) return [];
      const { page, x, y, width, size } = boxes[0];
      const text = replacementOf(change).trim();
      const noteSize = size * NOTE_SCALE;
      const noteWidth = (measure(text, "sans-serif") / 100) * noteSize * 1.12;
      const pageWidth = this.pageSizes[page - 1].width;
      const note = { id: change.id, page, boxes, text, size: noteSize };

      const left = Math.max(2, Math.min(change.start === change.end ? x - noteWidth / 2 : x, pageWidth - noteWidth - 2));
      const hasRoom = !this.items.some((item) =>
        item.page === page && item.y > y + size * 0.5 && item.y < y + size * 1.4 && item.x < left + noteWidth && item.x + item.width > left);
      if (hasRoom) return [{ ...note, x: left, y: y + size * 0.84, place: "above" }];

      // A missing comma is simply written in its place, the way a teacher would do it.
      const added = change.corrected.startsWith(change.original) ? change.corrected.slice(change.original.length) : "";
      if (change.original && /^[.,;:!?]$/.test(added)) {
        const last = boxes[boxes.length - 1];
        return [{ ...note, page: last.page, text: added, size: last.size * 1.15, x: last.x + last.width, y: last.y, place: "inline" }];
      }

      // Two rows of notes fit beside one line of text, first on the right and then on the left.
      const edge = edges[page - 1];
      for (const side of ["r", "l"] as const) {
        for (const row of [0, 1]) {
          const key = `${side}${row}:${page}:${Math.round(y)}`;
          const noteY = y + size * (row ? -0.2 : 0.42);
          if (side === "r") {
            const start = used.get(key) ?? edge.right + size * 0.6;
            if (start + noteWidth > pageWidth - 6) continue;
            used.set(key, start + noteWidth + size * 0.8);
            return [{ ...note, x: start, y: noteY, place: "margin" }];
          }
          const start = (used.get(key) ?? edge.left - size * 0.6) - noteWidth;
          if (start < 6) continue;
          used.set(key, start - size * 0.8);
          return [{ ...note, x: start, y: noteY, place: "margin" }];
        }
      }
      return [{ ...note, x: x + width, y, place: "none" }];
    });
  }

  async renderPage(page: number, canvas: HTMLCanvasElement, width: number) {
    const proxy = await this.source.getPage(page);
    const scale = (width / proxy.getViewport({ scale: 1 }).width) * Math.min(2, window.devicePixelRatio || 1);
    const viewport = proxy.getViewport({ scale });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await proxy.render({ canvas, viewport }).promise;
  }

  /** Turns a place in the PDF into a place on the drawn page, measured from the top left corner. */
  async toView(page: number) {
    const viewport = (await this.source.getPage(page)).getViewport({ scale: 1 });
    return (x: number, y: number) => viewport.convertToViewportPoint(x, y) as [number, number];
  }

  /** The user's own PDF with the corrections written on it. `explain` is the note that opens on a click. */
  async build(changes: DocumentChange[], explain: (c: DocumentChange) => string): Promise<Blob> {
    const { PDFDocument } = await import("@cantoo/pdf-lib");
    const pdf = await PDFDocument.load(this.data);
    await this.mark(pdf, changes, explain);
    return toBlob(await pdf.save());
  }

  /** Whether the words can be changed in the text itself. On a picture they can only be marked. */
  get hasText() {
    return this.scannedPages.size < this.pageCount;
  }

  /**
   * The user's own PDF with the right words in the text. What cannot be changed there is marked, as in `build`,
   * and `marked` says how many places that are.
   */
  async buildClean(changes: DocumentChange[], explain: (c: DocumentChange) => string): Promise<{ blob: Blob; marked: number }> {
    const [lib, { PdfText }] = await Promise.all([import("@cantoo/pdf-lib"), import("./pdfText")]);
    const left = new Set(changes.filter((change) => this.isScanned(change.block)).map((change) => change.id));
    // Every changed page is read again before it is given out. A page that does not say what it should is only marked.
    for (;;) {
      const pdf = await lib.PDFDocument.load(this.data);
      const edits = this.textEdits(changes.filter((change) => !left.has(change.id)));
      let failed = new Set<number>();
      if (edits.length) {
        const text = new PdfText(lib, pdf);
        const spare = text.needsSpare(edits) ? { regular: await embedSpare(pdf, regularFontUrl), bold: await embedSpare(pdf, fontUrl) } : null;
        failed = text.write(edits, spare);
      }
      const written = changes.filter((change) => !left.has(change.id) && !failed.has(change.id));
      const wrong = written.length ? await this.wrongPages(await pdf.save(), written) : new Set<number>();
      if (wrong.size) {
        written.filter((change) => wrong.has(this.pageOf(change.block))).forEach((change) => left.add(change.id));
        continue;
      }
      const marked = changes.filter((change) => left.has(change.id) || failed.has(change.id));
      if (marked.length) await this.mark(pdf, marked, explain);
      return { blob: toBlob(await pdf.save()), marked: marked.length };
    }
  }

  /** The page a paragraph starts on. */
  pageOf(block: number): number {
    return this.items[this.places[block].find(Boolean)!.item].page;
  }

  private textEdits(changes: DocumentChange[]): TextEdit[] {
    const byBlock = new Map<number, DocumentChange[]>();
    for (const change of changes) byBlock.set(change.block, [...(byBlock.get(change.block) ?? []), change]);
    return [...byBlock].map(([block, own]) => ({
      text: this.blocks[block],
      places: this.places[block].map((place) => place && { page: this.items[place.item].page, item: this.items[place.item], at: place.at }),
      changes: own.map((change) => ({ id: change.id, start: change.start, end: change.end, replacement: replacementOf(change) })),
    }));
  }

  /** Reads the changed pages of the new file and compares them with the corrected text. */
  private async wrongPages(data: Uint8Array, changes: DocumentChange[]): Promise<Set<number>> {
    const { getDocument } = await import("pdfjs-dist");
    const source = await getDocument({ data, isEvalSupported: false }).promise;
    const plain = (texts: string[]) => texts.join("").replace(/[\s-]/g, "");
    const corrected = applyChanges(this.blocks, changes);
    const wrong = new Set<number>();
    try {
      for (const page of new Set(changes.map((change) => this.pageOf(change.block)))) {
        const items = readItems(await (await source.getPage(page)).getTextContent(), page);
        const expected = corrected.filter((_, block) => this.places[block].some(Boolean) && this.pageOf(block) === page);
        if (plain(joinLines(toSegments(items, [])).map((segment) => segment.text)) !== plain(expected)) wrong.add(page);
      }
    } finally {
      source.loadingTask.destroy();
    }
    return wrong;
  }

  private async mark(pdf: PDFDocument, changes: DocumentChange[], explain: (c: DocumentChange) => string) {
    const [{ PDFName, PDFHexString, rgb }, font] = await Promise.all([import("@cantoo/pdf-lib"), embedFont(pdf, fontUrl)]);
    const pages = pdf.getPages();

    const byId = new Map(changes.map((change) => [change.id, change]));
    for (const { id, page, boxes, text, x, y, size, place } of this.notes(changes)) {
      const change = byId.get(id)!;
      const target = pages[page - 1];
      if (change.start < change.end) {
        for (const box of boxes) {
          const under = box.y - box.size * 0.16;
          pages[box.page - 1].drawLine({ start: { x: box.x, y: under }, end: { x: box.x + box.width, y: under }, thickness: Math.max(0.8, box.size * 0.09), color: rgb(...RED) });
        }
      }
      if (place !== "none") target.drawText(text, { x, y, size, font, color: rgb(...GREEN) });

      const own = boxes.filter((box) => box.page === page);
      const first = own[0];
      const note = pdf.context.obj({
        Type: "Annot", Subtype: "Highlight", F: 4, C: [0.62, 0.93, 0.76], CA: 0.35,
        Rect: [
          Math.min(...own.map((box) => box.x)), Math.min(...own.map((box) => box.y - box.size * 0.25)),
          Math.max(...own.map((box) => box.x + Math.max(box.width, 2))), first.y + first.size,
        ],
        QuadPoints: own.flatMap((box) => {
          const right = box.x + Math.max(box.width, 2);
          return [box.x, box.y + box.size * 0.8, right, box.y + box.size * 0.8, box.x, box.y - box.size * 0.22, right, box.y - box.size * 0.22];
        }),
      });
      note.set(PDFName.of("T"), PDFHexString.fromText("GrammaBG"));
      note.set(PDFName.of("Contents"), PDFHexString.fromText(explain(change)));
      target.node.addAnnot(pdf.context.register(note));
    }
  }

  close() {
    this.source.loadingTask.destroy();
  }
}

const toBlob = (bytes: Uint8Array) => new Blob([bytes as BlobPart], { type: "application/pdf" });

const embedFont = async (pdf: PDFDocument, url: string) => {
  const [fontkit, file] = await Promise.all([import("@pdf-lib/fontkit"), fetch(url)]);
  if (!file.ok) throw new Error("Font could not be loaded.");
  pdf.registerFontkit(fontkit.default);
  return pdf.embedFont(await file.arrayBuffer(), { subset: false });
};

const embedSpare = async (pdf: PDFDocument, url: string): Promise<SpareFont> => {
  const font = await embedFont(pdf, url);
  const letters = new Set(font.getCharacterSet());
  return {
    has: (letter) => letters.has(letter.codePointAt(0)!),
    encode: (letter) => font.encodeText(letter).toString(),
    width: (letter, size) => font.widthOfTextAtSize(letter, size),
    addTo: (page) => page.node.newFontDictionary("GrammaBG", font.ref).asString().slice(1),
  };
};

type PdfPage = Awaited<ReturnType<PdfSource["getPage"]>>;

/** 200 dots per inch are enough for the reader. More only takes longer. */
const readingScale = (page: PdfPage) => {
  const { width, height } = page.getViewport({ scale: 1 });
  return Math.min(200 / 72, 2600 / Math.max(width, height));
};

const drawForReading = async (page: PdfPage): Promise<HTMLCanvasElement> => {
  const viewport = page.getViewport({ scale: readingScale(page) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas;
};

const placeOnPage = async (page: PdfPage, words: ScannedWord[], number: number): Promise<Item[]> => {
  const scale = readingScale(page);
  const viewport = page.getViewport({ scale });
  return words.map(({ text, x, y, width, size, confidence }) => {
    const [left, base] = viewport.convertToPdfPoint(x, y) as [number, number];
    return { page: number, text, x: left, y: base, width: width / scale, size: size / scale, family: "sans-serif", confidence };
  });
};

type TextContent = Awaited<ReturnType<PdfPage["getTextContent"]>>;

const readItems = (content: TextContent, page: number): Item[] =>
  content.items.flatMap((raw) => {
    // Spaces are read from the distances: between two table cells there is often one very wide space.
    if (!("str" in raw) || !raw.str.trim()) return [];
    const [a, b, , d, x, y] = raw.transform as number[];
    // Text that is turned sideways is left alone.
    if (Math.abs(b) > Math.abs(a) * 0.05) return [];
    return [{ page, text: raw.str, x, y, width: raw.width, size: Math.abs(d) || raw.height, family: content.styles[raw.fontName]?.fontFamily ?? "sans-serif" }];
  });

/** Puts the pieces of one page together to lines and cells. The pieces that are used are added to `items`. */
const toSegments = (own: Item[], items: Item[]): Segment[] => {
  const segments: Segment[] = [];
  let current: Segment | null = null;
  for (const raw of own) {
    const { x, y, size, width } = raw;
    // The small numbers of footnotes would stick to the words beside them.
    const isDigits = /^\d+$/.test(raw.text.trim());
    if (isDigits && current && size < current.size * 0.75) continue;
    if (current && /^\d+$/.test(current.text.trim()) && current.size < size * 0.75) {
      segments.pop();
      current = null;
    }
    const gap: number = current ? x - current.right : 0;
    const sameLine = current !== null && Math.abs(current.y - y) < size * 0.4 && gap > -size && gap < size * 2.2;
    if (!sameLine) {
      current = { text: "", places: [], page: raw.page, x, right: x, y, size };
      segments.push(current);
    } else if (gap > size * 0.15 && !/\s$/.test(current!.text) && !/^\s/.test(raw.text)) {
      current!.text += " ";
      current!.places.push(null);
    }
    const item = items.length;
    items.push(raw);
    current!.text += raw.text;
    for (let at = 0; at < raw.text.length; at++) current!.places.push({ item, at });
    current!.right = x + width;
    current!.size = Math.max(current!.size, size);
  }

  for (let i = 1; i < segments.length; i++) {
    const [a, b] = [segments[i - 1], segments[i]];
    if (a.page === b.page && Math.abs(a.y - b.y) < Math.min(a.size, b.size) * 0.4) a.cell = b.cell = true;
  }
  return segments;
};

const findTables = (segments: Segment[]): TableCell[][][] => {
  const tables: TableCell[][][] = [];
  let last: Segment | null = null;
  segments.forEach((segment, block) => {
    const cell = { text: segment.text, block };
    if (!segment.cell) last = null;
    else {
      const near = last !== null && last.page === segment.page;
      if (near && Math.abs(last!.y - segment.y) < segment.size * 0.4) tables[tables.length - 1][tables[tables.length - 1].length - 1].push(cell);
      else if (near && last!.y > segment.y && last!.y - segment.y < segment.size * 4) tables[tables.length - 1].push([cell]);
      else tables.push([[cell]]);
      last = segment;
    }
  });
  return tables;
};

/** Prefixes that keep their hyphen: "по-голям" cut at the end of a line is still "по-голям". */
const KEEPS_HYPHEN = /(^|\s)(по|най|кой|какво|где|все|ново|старо)-$/i;

/** Lines of one paragraph become one text, so that the corrector sees whole sentences. */
const joinLines = (segments: Segment[]): Segment[] => {
  const pageRight = new Map<number, number>();
  for (const s of segments) pageRight.set(s.page, Math.max(pageRight.get(s.page) ?? 0, s.right));

  const out: Segment[] = [];
  let last: Segment | null = null;
  for (const line of segments) {
    const text = line.text.trimStart();
    const places = line.places.slice(line.text.length - text.length);
    const previous = out[out.length - 1];
    const drop = last ? last.y - line.y : 0;
    const continues =
      last !== null && previous !== undefined && !last.cell && !line.cell && last.page === line.page &&
      drop > 0 && drop < last.size * 2 && Math.abs(last.size - line.size) < last.size * 0.12 &&
      line.x <= last.x + last.size * 0.6 &&
      last.right > pageRight.get(line.page)! * 0.8 && !/^[-•–\u2022]|^\d+[.)]\s/.test(text);
    if (continues) {
      const hyphen = /\p{L}-$/u.test(previous.text) && /^\p{Ll}/u.test(text);
      if (hyphen && !KEEPS_HYPHEN.test(previous.text)) {
        previous.text = previous.text.slice(0, -1);
        previous.places.pop();
      } else if (!hyphen && !/\s$/.test(previous.text)) {
        previous.text += " ";
        previous.places.push(null);
      }
      previous.text += text;
      previous.places.push(...places);
    } else out.push({ ...line, text, places: [...places] });
    last = line;
  }
  for (const s of out) {
    const text = s.text.trimEnd();
    s.places.length = text.length;
    s.text = text;
  }
  return out;
};
