import fontUrl from "@/assets/fonts/NotoSans-SemiBold-Cyrillic.ttf?url";
import { replacementOf, type DocumentChange } from "./changes";
import type { TableCell } from "./checks";

/**
 * Reads a PDF and writes the corrections on its own pages, the way a teacher marks a paper:
 * the wrong word is underlined and the right one stands above it.
 */

type PdfSource = Awaited<ReturnType<typeof import("pdfjs-dist")["getDocument"]>["promise"]>;

export class ScannedPdfError extends Error {}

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
  ) {}

  get pageCount() {
    return this.source.numPages;
  }

  static async open(data: ArrayBuffer): Promise<PdfFile> {
    const [pdfjs, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const bytes = new Uint8Array(data);
    // pdfjs takes over the array it is given, so it gets a copy.
    const source = await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;

    const items: Item[] = [];
    const segments: Segment[] = [];
    const pageSizes: { width: number; height: number }[] = [];
    for (let page = 1; page <= source.numPages; page++) {
      const proxy = await source.getPage(page);
      const { width, height } = proxy.getViewport({ scale: 1 });
      pageSizes.push({ width, height });
      const content = await proxy.getTextContent();
      let current: Segment | null = null;
      for (const raw of content.items) {
        // Spaces are read from the distances: between two table cells there is often one very wide space.
        if (!("str" in raw) || !raw.str.trim()) continue;
        const [a, b, , d, x, y] = raw.transform as number[];
        // Text that is turned sideways is left alone.
        if (Math.abs(b) > Math.abs(a) * 0.05) continue;
        const size = Math.abs(d) || raw.height;
        // The small numbers of footnotes would stick to the words beside them.
        const isDigits = /^\d+$/.test(raw.str.trim());
        if (isDigits && current && current.page === page && size < current.size * 0.75) continue;
        if (current && /^\d+$/.test(current.text.trim()) && current.size < size * 0.75) {
          segments.pop();
          current = null;
        }
        const gap: number = current ? x - current.right : 0;
        const sameLine = current !== null && current.page === page && Math.abs(current.y - y) < size * 0.4 && gap > -size && gap < size * 2.2;
        if (!sameLine) {
          current = { text: "", places: [], page, x, right: x, y, size };
          segments.push(current);
        } else if (gap > size * 0.15 && !/\s$/.test(current!.text) && !/^\s/.test(raw.str)) {
          current!.text += " ";
          current!.places.push(null);
        }
        const item = items.length;
        items.push({ page, text: raw.str, x, y, width: raw.width, size, family: content.styles[raw.fontName]?.fontFamily ?? "sans-serif" });
        current!.text += raw.str;
        for (let at = 0; at < raw.str.length; at++) current!.places.push({ item, at });
        current!.right = x + raw.width;
        current!.size = Math.max(current!.size, size);
      }
    }

    for (let i = 1; i < segments.length; i++) {
      const [a, b] = [segments[i - 1], segments[i]];
      if (a.page === b.page && Math.abs(a.y - b.y) < Math.min(a.size, b.size) * 0.4) a.cell = b.cell = true;
    }

    const letters = segments.map((s) => s.text).join("").replace(/\s/g, "");
    if (letters.length < 3 || !/\p{L}/u.test(letters)) throw new ScannedPdfError();

    const joined = joinLines(segments);
    return new PdfFile(bytes, source, items, joined.map((s) => s.places), pageSizes, joined.map((s) => s.text), findTables(joined));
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
    const [{ PDFDocument, PDFName, PDFHexString, rgb }, fontkit, fontFile] = await Promise.all([
      import("@cantoo/pdf-lib"), import("@pdf-lib/fontkit"), fetch(fontUrl),
    ]);
    if (!fontFile.ok) throw new Error("Font could not be loaded.");
    const pdf = await PDFDocument.load(this.data);
    pdf.registerFontkit(fontkit.default);
    const font = await pdf.embedFont(await fontFile.arrayBuffer(), { subset: false });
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
    return new Blob([(await pdf.save()) as BlobPart], { type: "application/pdf" });
  }

  close() {
    this.source.loadingTask.destroy();
  }
}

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
