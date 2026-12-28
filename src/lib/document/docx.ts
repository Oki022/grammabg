import JSZip from "jszip";
import { replacementOf, type DocumentChange } from "./changes";
import type { TableCell } from "./checks";

/**
 * Reads a Word file and writes corrections back into it.
 *
 * Only the letters inside the corrected words are touched. Everything else (styles, tables, pictures,
 * headers, page setup) stays as the user uploaded it, and the file never leaves the browser.
 */

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const MC = "http://schemas.openxmlformats.org/markup-compatibility/2006";
const DOCUMENT = "word/document.xml";
const COMMENTS = "word/comments.xml";
const RELATIONS = "word/_rels/document.xml.rels";
const CONTENT_TYPES = "[Content_Types].xml";
const COMMENTS_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml";
const COMMENTS_RELATION = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments";
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const AUTHOR = "GrammaBG";

/**
 * clean: the corrected document. tracked: every correction is a Word revision that can be accepted or rejected.
 * view: like tracked, with a bookmark before each correction, so that the page on the screen can find it.
 */
export type BuildMode = "clean" | "tracked" | "view";

interface Span {
  node: Element;
  start: number;
  end: number;
}

interface Paragraph {
  element: Element;
  spans: Span[];
  text: string;
}

const isW = (node: Node, name: string): node is Element =>
  node.nodeType === 1 && (node as Element).namespaceURI === W && (node as Element).localName === name;

const parseXml = (xml: string) => new DOMParser().parseFromString(xml, "application/xml");
const serializeXml = (doc: Document) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${new XMLSerializer().serializeToString(doc.documentElement)}`;

const readParagraph = (element: Element): Paragraph => {
  const spans: Span[] = [];
  let text = "";
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType !== 1) continue;
      // A text box holds paragraphs of its own; deleted text is not part of the document.
      if (isW(child, "p") || isW(child, "del") || isW(child, "moveFrom")) continue;
      if (isW(child, "t")) {
        const value = child.textContent ?? "";
        if (value) spans.push({ node: child, start: text.length, end: text.length + value.length });
        text += value;
      } else if (isW(child, "tab") && child.parentNode && isW(child.parentNode, "r")) text += "\t";
      else if (isW(child, "br") || isW(child, "cr")) text += "\n";
      else if (isW(child, "noBreakHyphen")) text += "\u2011";
      else walk(child);
    }
  };
  walk(element);
  return { element, spans, text };
};

const inFallback = (element: Element) => {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (node.namespaceURI === MC && node.localName === "Fallback") return true;
  }
  return false;
};

/** `main` are the paragraphs the user sees; `copies` are the versions kept for old programs. */
const readParagraphs = (doc: Document) => {
  const main: Paragraph[] = [];
  const copies: Paragraph[] = [];
  for (const element of Array.from(doc.getElementsByTagNameNS(W, "p"))) {
    (inFallback(element) ? copies : main).push(readParagraph(element));
  }
  return { main, copies };
};

const make = (doc: Document, name: string, attributes: Record<string, string> = {}) => {
  const element = doc.createElementNS(W, `w:${name}`);
  for (const [key, value] of Object.entries(attributes)) element.setAttributeNS(W, `w:${key}`, value);
  return element;
};

const setText = (node: Element, text: string) => {
  node.textContent = text;
  node.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
};

const runOf = (node: Element) => {
  let run: Node = node.parentNode!;
  while (!isW(run, "r")) run = run.parentNode!;
  return run;
};

/**
 * Prepares a copy for the page on the screen: earlier revisions are accepted, and links and fields give up
 * their frame, because the viewer shows no corrections inside them.
 */
const flatten = (doc: Document) => {
  for (const name of ["del", "moveFrom"]) {
    for (const mark of Array.from(doc.getElementsByTagNameNS(W, name))) mark.remove();
  }
  for (const name of ["ins", "moveTo", "hyperlink", "smartTag", "fldSimple"]) {
    for (const mark of Array.from(doc.getElementsByTagNameNS(W, name))) mark.replaceWith(...Array.from(mark.childNodes));
  }
};

/** Moves everything after `node` into a new run with the same formatting. */
const splitRunAfter = (node: Element) => {
  if (!node.nextSibling) return;
  const run = runOf(node);
  const rest = run.cloneNode(false) as Element;
  const format = Array.from(run.childNodes).find((child) => isW(child, "rPr"));
  if (format) rest.appendChild(format.cloneNode(true));
  while (node.nextSibling) rest.appendChild(node.nextSibling);
  run.parentNode!.insertBefore(rest, run.nextSibling);
};

/** Cuts the text at `offset` and returns the second half, which stands in a run of its own. */
const splitText = (node: Element, offset: number): Element => {
  const text = node.textContent ?? "";
  const tail = node.cloneNode(false) as Element;
  setText(tail, text.slice(offset));
  setText(node, text.slice(0, offset));
  node.parentNode!.insertBefore(tail, node.nextSibling);
  splitRunAfter(node);
  return tail;
};

/** Gives the text [from, to) of a span a run that holds nothing else. */
const isolate = (span: Span, from: number, to: number): Element => {
  if (to < span.end) splitText(span.node, to - span.start);
  else splitRunAfter(span.node);
  const node = from > span.start ? splitText(span.node, from - span.start) : span.node;
  const before = node.previousSibling;
  if (before && !isW(before, "rPr")) splitRunAfter(before as Element);
  return runOf(node);
};

/** A piece of the text that the page on the screen has to find again. */
export interface TextPlace {
  block: number;
  start: number;
  end: number;
}

/** Puts one bookmark before the place and one after it. */
const markPlace = (paragraph: Paragraph, { start, end }: TextPlace, index: number) => {
  const doc = paragraph.element.ownerDocument;
  const runs = paragraph.spans.filter((s) => s.start < end && s.end > start).reverse()
    .map((span) => isolate(span, Math.max(start, span.start), Math.min(end, span.end)));
  if (!runs.length) return;
  const mark = (name: string, id: number, next: Node | null, parent: Node) => {
    parent.insertBefore(make(doc, "bookmarkStart", { id: String(id), name: `${name}_${index}` }), next);
    parent.insertBefore(make(doc, "bookmarkEnd", { id: String(id) }), next);
  };
  const [last, first] = [runs[0], runs[runs.length - 1]];
  mark("gbgs", 950000 + index * 2, first, first.parentNode!);
  mark("gbge", 950001 + index * 2, last.nextSibling, last.parentNode!);
};

/** The smallest piece that really changes: only the comma, or only the letters when a word has mixed formatting. */
const narrow = (change: DocumentChange, whole: boolean, spans: Span[]) => {
  let { start, end } = change;
  let text = replacementOf(change);
  const { original, corrected } = change;
  const mixed = spans.filter((s) => s.start < end && s.end > start).length > 1;
  if (start === end || (whole && !mixed)) return { start, end, text };
  if (mixed || (change.kind === "punctuation" && corrected.startsWith(original))) {
    const source = original;
    if (source.length !== end - start) return { start, end, text };
    let head = 0;
    while (head < source.length && head < text.length && source[head] === text[head]) head++;
    let tail = 0;
    while (tail < source.length - head && tail < text.length - head && source[source.length - 1 - tail] === text[text.length - 1 - tail]) tail++;
    text = text.slice(head, text.length - tail);
    start += head;
    end -= tail;
  }
  return { start, end, text };
};

interface Writer {
  mode: BuildMode;
  revision: number;
  date: string;
  comment?: (change: DocumentChange) => number | null;
}

const applyToParagraph = (paragraph: Paragraph, changes: DocumentChange[], writer: Writer) => {
  const doc = paragraph.element.ownerDocument;
  const revision = (name: "ins" | "del") =>
    make(doc, name, { id: String(writer.revision++), author: AUTHOR, date: writer.date });

  for (const change of [...changes].sort((a, b) => b.start - a.start)) {
    const { start, end, text } = narrow(change, writer.mode === "view", paragraph.spans);
    const spans = paragraph.spans;

    if (start === end) {
      const span = [...spans].reverse().find((s) => s.start < start && s.end >= start) ?? spans.find((s) => s.end >= start);
      if (!span) continue;
      const at = Math.max(start, span.start);
      const run = isolate(span, span.start, at);
      span.end = at;
      const added = writeAdded(run, text, writer, revision);
      run.parentNode!.insertBefore(added, at > span.start ? run.nextSibling : run);
      decorate(change, added, added, writer, doc);
      continue;
    }

    const touched = spans.filter((s) => s.start < end && s.end > start);
    if (!touched.length) continue;
    const removed: Element[] = [];
    for (const span of [...touched].reverse()) {
      const from = Math.max(start, span.start);
      removed.unshift(isolate(span, from, Math.min(end, span.end)));
      span.end = from;
    }
    // The new word looks like the longest part of the old one.
    const model = removed.reduce((a, b) => ((b.textContent ?? "").length > (a.textContent ?? "").length ? b : a));
    const last = removed[removed.length - 1];

    if (writer.mode === "clean") {
      if (text) last.parentNode!.insertBefore(writeAdded(model, text, writer, revision), last.nextSibling);
      removed.forEach((run) => run.remove());
      continue;
    }

    const added = text ? writeAdded(model, text, writer, revision) : null;
    const marks = removed.map((run) => {
      const mark = revision("del");
      run.parentNode!.insertBefore(mark, run);
      mark.appendChild(run);
      for (const node of Array.from(run.childNodes)) {
        if (!isW(node, "t")) continue;
        const gone = make(doc, "delText");
        setText(gone, node.textContent ?? "");
        run.replaceChild(gone, node);
      }
      return mark;
    });
    const lastMark = marks[marks.length - 1];
    if (added) lastMark.parentNode!.insertBefore(added, lastMark.nextSibling);
    decorate(change, marks[0], added ?? lastMark, writer, doc);
  }
};

const writeAdded = (model: Element, text: string, writer: Writer, revision: (name: "ins") => Element): Element => {
  const doc = model.ownerDocument;
  const run = model.cloneNode(false) as Element;
  const format = Array.from(model.childNodes).find((child) => isW(child, "rPr"));
  if (format) run.appendChild(format.cloneNode(true));
  const node = make(doc, "t");
  setText(node, text);
  run.appendChild(node);
  // A revision may not stand inside another insertion.
  if (writer.mode === "clean" || (model.parentElement && isW(model.parentElement, "ins"))) return run;
  const mark = revision("ins");
  mark.appendChild(run);
  return mark;
};

const decorate = (change: DocumentChange, first: Element, last: Element, writer: Writer, doc: Document) => {
  const parent = first.parentNode!;
  if (writer.mode === "view") {
    const id = String(900000 + change.id);
    parent.insertBefore(make(doc, "bookmarkStart", { id, name: `gbg_${change.id}` }), first);
    parent.insertBefore(make(doc, "bookmarkEnd", { id }), first);
    return;
  }
  const comment = writer.mode === "tracked" ? writer.comment?.(change) ?? null : null;
  if (comment === null) return;
  const id = String(comment);
  parent.insertBefore(make(doc, "commentRangeStart", { id }), first);
  const reference = make(doc, "r");
  reference.appendChild(make(doc, "commentReference", { id }));
  last.parentNode!.insertBefore(make(doc, "commentRangeEnd", { id }), last.nextSibling);
  const rangeEnd = last.nextSibling!;
  rangeEnd.parentNode!.insertBefore(reference, rangeEnd.nextSibling);
};

export class WordFile {
  /** The text of every paragraph: the body first, then notes, headers and footers. */
  readonly blocks: string[];
  /** Cell texts of every table, for checking the sums. `block` is the paragraph a finding points to. */
  readonly tables: TableCell[][][];

  private constructor(private readonly zip: JSZip, private readonly parts: { path: string; xml: string; first: number }[],
    blocks: string[], tables: TableCell[][][]) {
    this.blocks = blocks;
    this.tables = tables;
  }

  static async open(data: ArrayBuffer | Uint8Array): Promise<WordFile> {
    const zip = await JSZip.loadAsync(data);
    if (!zip.file(DOCUMENT)) throw new Error("Not a Word file");
    const others = Object.keys(zip.files).filter((path) => /^word\/(footnotes|endnotes|header\d*|footer\d*)\.xml$/.test(path)).sort();

    const parts: { path: string; xml: string; first: number }[] = [];
    const blocks: string[] = [];
    const tables: TableCell[][][] = [];
    for (const path of [DOCUMENT, ...others]) {
      const xml = await zip.file(path)!.async("string");
      const doc = parseXml(xml);
      if (doc.getElementsByTagName("parsererror").length) {
        if (path === DOCUMENT) throw new Error("Unreadable Word file");
        continue;
      }
      const { main } = readParagraphs(doc);
      parts.push({ path, xml, first: blocks.length });
      const index = new Map(main.map((p, i) => [p.element, blocks.length + i]));
      for (const table of Array.from(doc.getElementsByTagNameNS(W, "tbl"))) {
        tables.push(Array.from(table.childNodes).filter((n): n is Element => isW(n, "tr")).map((row) =>
          Array.from(row.childNodes).filter((n): n is Element => isW(n, "tc")).map((cell) => {
            const own = Array.from(cell.getElementsByTagNameNS(W, "p")).filter((p) => index.has(p));
            return { text: own.map((p) => blockText(main, index.get(p)! - blocks.length)).join(" ").trim(), block: own.length ? index.get(own[0])! : -1 };
          })));
      }
      blocks.push(...main.map((p) => p.text));
    }
    return new WordFile(zip, parts, blocks, tables);
  }

  /** `explain` gives the text of the Word comment beside a correction; an empty text means no comment. */
  async build(changes: DocumentChange[], mode: BuildMode, options: { explain?: (c: DocumentChange) => string; places?: TextPlace[] } = {}): Promise<Blob> {
    const zip = new JSZip();
    for (const [path, file] of Object.entries(this.zip.files)) {
      if (!file.dir) zip.file(path, await file.async("uint8array"), { date: file.date });
    }

    const byBlock = new Map<number, DocumentChange[]>();
    for (const change of changes) byBlock.set(change.block, [...(byBlock.get(change.block) ?? []), change]);

    const comments = mode === "tracked" && options.explain ? await CommentList.open(zip) : null;
    const writer: Writer = { mode, revision: 700000, date: `${new Date().toISOString().slice(0, 19)}Z` };

    for (const { path, xml, first } of this.parts) {
      const doc = parseXml(xml);
      if (mode === "view") flatten(doc);
      const { main, copies } = readParagraphs(doc);
      let dirty = mode === "view";
      // Word allows comments only in the body of the document.
      writer.comment = path === DOCUMENT && comments
        ? (change) => { const text = options.explain!(change); return text ? comments.add(text, writer.date) : null; }
        : undefined;

      main.forEach((original, i) => {
        let paragraph = original;
        for (const [index, place] of (mode === "view" ? options.places ?? [] : []).entries()) {
          if (place.block !== first + i) continue;
          markPlace(paragraph, place, index);
          paragraph = readParagraph(paragraph.element);
        }
        const own = byBlock.get(first + i);
        if (own) {
          dirty = true;
          applyToParagraph(paragraph, own, writer);
          for (const copy of copies.filter((c) => c.text === original.text)) applyToParagraph(copy, own, { ...writer, comment: undefined, revision: (writer.revision += 1000) });
        }
      });
      if (dirty) zip.file(path, serializeXml(doc));
    }
    comments?.save(zip);
    return zip.generateAsync({ type: "blob", mimeType: DOCX_MIME, compression: "DEFLATE" });
  }
}

const blockText = (paragraphs: Paragraph[], i: number) => paragraphs[i]?.text ?? "";

/** The comments of the document. New ones are added after those the author already has. */
class CommentList {
  private next: number;
  private added = 0;

  private constructor(private readonly doc: Document, private readonly isNew: boolean, private readonly types: string, private readonly relations: string) {
    const ids = Array.from(doc.getElementsByTagNameNS(W, "comment"), (c) => Number(c.getAttributeNS(W, "id")) || 0);
    this.next = Math.max(-1, ...ids) + 1;
  }

  static async open(zip: JSZip) {
    const existing = await zip.file(COMMENTS)?.async("string");
    return new CommentList(
      parseXml(existing ?? `<w:comments xmlns:w="${W}"/>`),
      !existing,
      await zip.file(CONTENT_TYPES)!.async("string"),
      (await zip.file(RELATIONS)?.async("string")) ?? `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`,
    );
  }

  add(text: string, date: string): number {
    const id = this.next++;
    const comment = make(this.doc, "comment", { id: String(id), author: AUTHOR, date, initials: "GBG" });
    const p = make(this.doc, "p");
    const r = make(this.doc, "r");
    const t = make(this.doc, "t");
    setText(t, text);
    r.appendChild(t);
    p.appendChild(r);
    comment.appendChild(p);
    this.doc.documentElement.appendChild(comment);
    this.added++;
    return id;
  }

  save(zip: JSZip) {
    if (!this.added) return;
    zip.file(COMMENTS, serializeXml(this.doc));
    if (!this.isNew) return;
    zip.file(CONTENT_TYPES, this.types.replace(/<\/Types>\s*$/, () => `<Override PartName="/${COMMENTS}" ContentType="${COMMENTS_TYPE}"/></Types>`));
    const entry = `<Relationship Id="rIdGrammaBG" Type="${COMMENTS_RELATION}" Target="comments.xml"/>`;
    zip.file(RELATIONS, /\/>\s*$/.test(this.relations) && !this.relations.includes("</Relationships>")
      ? this.relations.replace(/\/>\s*$/, () => `>${entry}</Relationships>`)
      : this.relations.replace("</Relationships>", () => `${entry}</Relationships>`));
  }
}

const escapeXml = (text: string) =>
  // eslint-disable-next-line no-control-regex
  text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A plain Word file with one paragraph per text. */
export const createDocx = async (paragraphs: string[]): Promise<Uint8Array> => {
  const zip = new JSZip();
  zip.file(CONTENT_TYPES, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/${DOCUMENT}" ContentType="${DOCX_MIME}.main+xml"/></Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="${DOCUMENT}"/></Relationships>`);
  zip.file(DOCUMENT, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}"><w:body>${
    paragraphs.map((text) => `<w:p><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`).join("")
  }<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
};
