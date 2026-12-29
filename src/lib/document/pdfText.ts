import type { PDFDict, PDFDocument, PDFObject, PDFPage } from "@cantoo/pdf-lib";

/**
 * Changes words inside the text of a PDF page. The wrong letters are taken out of the page, the right ones are
 * written with the font of the file, and the rest of the line moves along. Nothing is painted over, so the old
 * word can no longer be found or copied.
 *
 * Only what is fully understood is touched. A word in a font that cannot be read stays, and the caller marks it.
 */

type Lib = typeof import("@cantoo/pdf-lib");
type Matrix = [number, number, number, number, number, number];

interface Font {
  /** Bytes for one letter. */
  bytes: 1 | 2;
  text: Map<number, string>;
  width: (code: number) => number;
  /** Letters that are drawn somewhere in the file. A font often holds nothing else. */
  used: Map<string, number>;
  /** The name without the mark of the part that is in the file: Word cuts one font into two. */
  family: string;
  bold: boolean;
  serif: boolean;
}

interface Glyph {
  op: number;
  code: number;
  text: string;
  isSpace: boolean;
  /** In page units, the start of the letter on its line. */
  x: number;
  y: number;
  width: number;
  size: number;
}

/** One command that writes text. */
interface TextOp {
  from: number;
  to: number;
  /** What has to stay in front of it: ' and " also move to the next line. */
  before: string;
  font: Font;
  fontName: string;
  fontSize: number;
  charSpace: number;
  wordSpace: number;
  stretch: number;
  /** Page units for one unit of text. */
  scale: number;
  x: number;
  /** Where the pen stands afterwards, measured from its start. */
  end: number;
  glyphs: number[];
}

interface Row {
  start: number;
  end: number;
  y: number;
}

interface PageText {
  source: string;
  ops: TextOp[];
  glyphs: Glyph[];
  /** Every line and every table cell: where it starts and ends. */
  rows: Row[];
  /** Where at least three of them end, from left to right: the edges of the columns. */
  edges: number[];
  fonts: Map<string, Font>;
  /** Text that could not be read. A line beside it stays as it is. */
  unknown: { x: number; y: number }[];
}

/** A letter of the text, as the reader of the PDF found it. */
export interface TextPlace {
  page: number;
  /** The piece of text it belongs to, with the place where that starts. */
  item: { text: string; x: number; y: number };
  at: number;
}

/** A paragraph with its corrections. The places of the text that no letter stands for are null. */
export interface TextEdit {
  text: string;
  places: (TextPlace | null)[];
  changes: { id: number; start: number; end: number; replacement: string }[];
}

/** A second font for letters that the font of the file does not hold. */
export interface SpareFont {
  has: (letter: string) => boolean;
  encode: (letter: string) => string;
  width: (letter: string, size: number) => number;
  addTo: (page: PDFPage) => string;
}
export interface SpareFonts {
  regular: SpareFont;
  bold: SpareFont;
}

const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5],
];

type Token = { kind: "number"; value: number } | { kind: "string"; value: string } | { kind: "name" | "word"; value: string } | { kind: "array"; value: Token[] };

const ESCAPES: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };
const SPACE = /[\0\t\n\f\r ]/;
const DELIMITER = /[\0\t\n\f\r ()<>[\]{}/%]/;

/** Reads the commands of a page one after the other. `run` gets each with its values and its place. */
const readCommands = (source: string, run: (name: string, values: Token[], from: number, to: number) => void) => {
  let i = 0;
  const readString = () => {
    let depth = 1;
    let out = "";
    i++;
    while (i < source.length) {
      const sign = source[i++];
      if (sign === "\\") {
        const next = source[i++];
        if (/[0-7]/.test(next)) {
          let digits = next;
          while (digits.length < 3 && /[0-7]/.test(source[i] ?? "")) digits += source[i++];
          out += String.fromCharCode(parseInt(digits, 8) & 255);
        } else if (next === "\r") { if (source[i] === "\n") i++; }
        else if (next !== "\n") out += ESCAPES[next] ?? next;
        continue;
      }
      if (sign === "(") depth++;
      if (sign === ")" && !--depth) break;
      out += sign;
    }
    return out;
  };
  const readToken = (): Token | null => {
    while (i < source.length) {
      if (SPACE.test(source[i])) i++;
      else if (source[i] === "%") while (i < source.length && !/[\r\n]/.test(source[i])) i++;
      else break;
    }
    if (i >= source.length) return null;
    const sign = source[i];
    if (sign === "(") return { kind: "string", value: readString() };
    if (sign === "<" && source[i + 1] !== "<") {
      const end = source.indexOf(">", i);
      let hex = source.slice(i + 1, end).replace(/\s/g, "");
      if (hex.length % 2) hex += "0";
      i = end + 1;
      return { kind: "string", value: hex.replace(/../g, (pair) => String.fromCharCode(parseInt(pair, 16))) };
    }
    if (sign === "[") {
      i++;
      const value: Token[] = [];
      for (;;) {
        const token = readToken();
        if (!token || (token.kind === "word" && token.value === "]")) return { kind: "array", value };
        value.push(token);
      }
    }
    if (sign === "/") {
      const from = ++i;
      while (i < source.length && !DELIMITER.test(source[i])) i++;
      return { kind: "name", value: source.slice(from, i).replace(/#([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))) };
    }
    if (/[\]{}<>)]/.test(sign)) {
      i += source.startsWith("<<", i) || source.startsWith(">>", i) ? 2 : 1;
      return { kind: "word", value: sign };
    }
    const from = i;
    while (i < source.length && !DELIMITER.test(source[i])) i++;
    const word = source.slice(from, i);
    return /^[+-]?[\d.]/.test(word) ? { kind: "number", value: parseFloat(word) || 0 } : { kind: "word", value: word };
  };

  let values: Token[] = [];
  let from = -1;
  for (;;) {
    while (i < source.length && SPACE.test(source[i])) i++;
    const start = i;
    const token = readToken();
    if (!token) return;
    if (from < 0) from = start;
    if (token.kind !== "word" || /^([<>]|true|false|null)$/.test(token.value)) { values.push(token); continue; }
    if (token.value === "BI") {
      // A picture inside the page: its bytes are no commands.
      const end = /\sEI(?=\s|$)/g;
      end.lastIndex = source.indexOf("ID", i);
      if (!end.exec(source)) return;
      i = end.lastIndex;
    } else run(token.value, values, from, i);
    values = [];
    from = -1;
  }
};

const fromUtf16 = (bytes: string) => {
  let out = "";
  for (let i = 0; i + 1 < bytes.length; i += 2) out += String.fromCharCode((bytes.charCodeAt(i) << 8) | bytes.charCodeAt(i + 1));
  return out;
};
const toCode = (bytes: string) => [...bytes].reduce((code, byte) => code * 256 + byte.charCodeAt(0), 0);

/** The table that says which letter a number in the file stands for. */
const readLetters = (source: string): Map<number, string> => {
  const letters = new Map<number, string>();
  readCommands(source, (name, values) => {
    const strings = values.filter((v): v is Extract<Token, { kind: "string" | "array" }> => v.kind === "string" || v.kind === "array");
    if (name === "endbfchar") {
      for (let i = 0; i + 1 < strings.length; i += 2) letters.set(toCode(strings[i].value as string), fromUtf16(strings[i + 1].value as string));
    }
    if (name === "endbfrange") {
      for (let i = 0; i + 2 < strings.length; i += 3) {
        const [first, last, target] = [toCode(strings[i].value as string), toCode(strings[i + 1].value as string), strings[i + 2]];
        for (let code = first; code <= Math.min(last, first + 65535); code++) {
          if (target.kind === "array") {
            const one = target.value[code - first];
            if (one?.kind === "string") letters.set(code, fromUtf16(one.value));
          } else {
            const text = fromUtf16(target.value);
            letters.set(code, text.slice(0, -1) + String.fromCharCode(text.charCodeAt(text.length - 1) + code - first));
          }
        }
      }
    }
  });
  return letters;
};

const latin1 = (bytes: Uint8Array) => {
  let out = "";
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return out;
};

const findRows = (glyphs: Glyph[]): Row[] => {
  const heights = new Map<number, Glyph[]>();
  for (const glyph of glyphs.filter((one) => !one.isSpace)) {
    const height = heights.get(Math.round(glyph.y));
    if (height) height.push(glyph);
    else heights.set(Math.round(glyph.y), [glyph]);
  }
  return [...heights.values()].flatMap((height) => {
    const rows: Row[] = [];
    for (const { x, y, width, size } of height.sort((a, b) => a.x - b.x)) {
      const last = rows[rows.length - 1];
      if (last && x - last.end < size) last.end = Math.max(last.end, x + width);
      else rows.push({ start: x, end: x + width, y });
    }
    return rows;
  });
};

const findEdges = (rows: Row[]): number[] => {
  const ends = rows.map((row) => row.end).sort((a, b) => a - b);
  return ends.filter((end, i) => i + 2 < ends.length && ends[i + 2] - end < 0.8);
};

class Reader {
  private readonly fonts = new Map<PDFObject, Font | null>();

  constructor(private readonly lib: Lib, private readonly pdf: PDFDocument) {}

  private decode(object: PDFObject | undefined): string {
    const { PDFRawStream, decodePDFRawStream } = this.lib;
    return object instanceof PDFRawStream ? latin1(decodePDFRawStream(object).decode()) : "";
  }

  private font(resources: PDFDict | undefined, name: string): Font | null {
    const { PDFName, PDFDict } = this.lib;
    const dict = resources?.lookup(PDFName.of("Font"));
    const font = dict instanceof PDFDict ? dict.lookup(PDFName.of(name)) : undefined;
    if (!(font instanceof PDFDict)) return null;
    if (!this.fonts.has(font)) this.fonts.set(font, this.readFont(font));
    return this.fonts.get(font)!;
  }

  private readFont(font: PDFDict): Font | null {
    const { PDFName, PDFDict, PDFArray, PDFNumber } = this.lib;
    const get = (dict: PDFDict, key: string) => dict.lookup(PDFName.of(key));
    const kind = get(font, "Subtype")?.toString();
    const text = readLetters(this.decode(get(font, "ToUnicode")));
    const name = get(font, "BaseFont")?.toString() ?? "";
    const look = { text, used: new Map<string, number>(), family: name.replace(/^\/[A-Z]{6}\+/, "/"), bold: /bold|black|heavy|semib/i.test(name), serif: /times|serif|georgia|cambria|garamond|roman|bookman|palatino|minion|constantia/i.test(name) && !/sans/i.test(name) };
    const widths = new Map<number, number>();
    const number = (object: PDFObject | undefined) => (object instanceof PDFNumber ? object.asNumber() : 0);

    if (kind === "/Type0") {
      if (!text.size || get(font, "Encoding")?.toString() !== "/Identity-H") return null;
      const list = get(font, "DescendantFonts");
      const inner = list instanceof PDFArray ? list.lookup(0) : undefined;
      if (!(inner instanceof PDFDict)) return null;
      const table = get(inner, "W");
      if (table instanceof PDFArray) {
        for (let i = 0; i < table.size();) {
          const first = number(table.lookup(i));
          const next = table.lookup(i + 1);
          if (next instanceof PDFArray) {
            for (let k = 0; k < next.size(); k++) widths.set(first + k, number(next.lookup(k)));
            i += 2;
          } else {
            for (let code = first; code <= number(next); code++) widths.set(code, number(table.lookup(i + 2)));
            i += 3;
          }
        }
      }
      const usual = get(inner, "DW");
      const other = usual instanceof PDFNumber ? usual.asNumber() : 1000;
      return { ...look, bytes: 2, width: (code) => widths.get(code) ?? other };
    }
    if (kind !== "/TrueType" && kind !== "/Type1") return null;
    if (!text.size) {
      // The usual way to write Latin letters and digits needs no table.
      if (get(font, "Encoding")?.toString() !== "/WinAnsiEncoding") return null;
      const decoder = new TextDecoder("windows-1252");
      for (let code = 32; code < 256; code++) text.set(code, decoder.decode(Uint8Array.of(code)));
    }
    const table = get(font, "Widths");
    if (!(table instanceof PDFArray)) return null;
    const first = number(get(font, "FirstChar"));
    for (let k = 0; k < table.size(); k++) widths.set(first + k, number(table.lookup(k)));
    return { ...look, bytes: 1, width: (code) => widths.get(code) ?? 0 };
  }

  page(page: PDFPage): PageText {
    const { PDFArray } = this.lib;
    const contents = page.node.Contents();
    const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => this.pdf.context.lookup(ref)) : [contents];
    const source = streams.map((stream) => this.decode(stream)).join("\n");
    const resources = page.node.Resources();
    const ops: TextOp[] = [];
    const glyphs: Glyph[] = [];
    const fonts = new Map<string, Font>();
    const unknown: PageText["unknown"] = [];

    let state = { matrix: [1, 0, 0, 1, 0, 0] as Matrix, font: null as Font | null, fontName: "", fontSize: 0, charSpace: 0, wordSpace: 0, stretch: 1, leading: 0, rise: 0 };
    const saved: (typeof state)[] = [];
    let line: Matrix = [1, 0, 0, 1, 0, 0];
    let pen = line;
    /** After text in an unknown font nobody knows where the pen stands, until the page places it again. */
    let isLost = false;
    const moveTo = (matrix: Matrix) => { line = pen = matrix; isLost = false; };
    const nextLine = (x: number, y: number) => moveTo(multiply([1, 0, 0, 1, x, y], line));

    const write = (pieces: Token[], from: number, to: number, before: string) => {
      const { font, fontSize, charSpace, wordSpace, stretch } = state;
      const start = multiply(pen, state.matrix);
      if (!font || !fontSize) isLost = true;
      if (!font || isLost) { unknown.push({ x: start[4], y: start[5] }); return; }
      const isUpright = start[0] > 0 && Math.abs(start[1]) < start[0] * 0.001;
      const op: TextOp = { from, to, before, font, fontName: state.fontName, fontSize, charSpace, wordSpace, stretch, scale: start[0], x: start[4], end: 0, glyphs: [] };
      for (const piece of pieces) {
        if (piece.kind === "number") op.end -= (piece.value / 1000) * fontSize * stretch;
        if (piece.kind !== "string") continue;
        for (let i = 0; i + font.bytes <= piece.value.length; i += font.bytes) {
          const code = toCode(piece.value.slice(i, i + font.bytes));
          const text = font.text.get(code) ?? "";
          const width = (font.width(code) / 1000) * fontSize * stretch;
          if (text.length === 1 && !font.used.has(text)) font.used.set(text, code);
          if (isUpright) {
            op.glyphs.push(glyphs.length);
            glyphs.push({ op: ops.length, code, text, isSpace: !text.trim(), x: op.x + op.end * op.scale, y: start[5] + state.rise * start[3], width: width * op.scale, size: Math.abs(fontSize * start[3]) });
          }
          op.end += width + (charSpace + (font.bytes === 1 && code === 32 ? wordSpace : 0)) * stretch;
        }
      }
      pen = multiply([1, 0, 0, 1, op.end, 0], pen);
      if (isUpright) ops.push(op);
    };

    readCommands(source, (name, values, from, to) => {
      const n = (i: number) => { const v = values[i]; return v?.kind === "number" ? v.value : 0; };
      switch (name) {
        case "q": saved.push({ ...state }); break;
        case "Q": state = saved.pop() ?? state; break;
        case "cm": state.matrix = multiply([n(0), n(1), n(2), n(3), n(4), n(5)], state.matrix); break;
        case "BT": moveTo([1, 0, 0, 1, 0, 0]); break;
        case "Tm": moveTo([n(0), n(1), n(2), n(3), n(4), n(5)]); break;
        case "Td": nextLine(n(0), n(1)); break;
        case "TD": state.leading = -n(1); nextLine(n(0), n(1)); break;
        case "T*": nextLine(0, -state.leading); break;
        case "TL": state.leading = n(0); break;
        case "Tc": state.charSpace = n(0); break;
        case "Tw": state.wordSpace = n(0); break;
        case "Tz": state.stretch = n(0) / 100; break;
        case "Ts": state.rise = n(0); break;
        case "Tf": {
          const font = values[0];
          state.fontName = font?.kind === "name" ? font.value : "";
          state.font = this.font(resources, state.fontName);
          state.fontSize = n(1);
          if (state.font) fonts.set(state.fontName, state.font);
          break;
        }
        case "Tj": write(values, from, to, ""); break;
        case "TJ": write(values[0]?.kind === "array" ? values[0].value : [], from, to, ""); break;
        case "'": nextLine(0, -state.leading); write(values, from, to, "T* "); break;
        case '"':
          state.wordSpace = n(0);
          state.charSpace = n(1);
          nextLine(0, -state.leading);
          write(values.slice(2), from, to, `${n(0)} Tw ${n(1)} Tc T* `);
          break;
      }
    });
    const rows = findRows(glyphs);
    return { source, ops, glyphs, rows, edges: findEdges(rows), fonts, unknown };
  }
}

/** One letter of the corrected line: from the page, or new. A cut says that something changed at this place. */
type Letter = { glyph: number; isNew?: undefined } | { glyph?: undefined; isNew: string };
const CUT = "";

interface Line {
  page: number;
  letters: Letter[];
  removed: Set<number>;
  ids: Set<number>;
}

interface Placed {
  /** New places of letters that stay. */
  x: Map<number, number>;
  removed: Set<number>;
  /** New letters, each behind a letter of the page or in front of it. */
  added: Map<number, { before: boolean; letters: { text: string; x: number }[] }>;
}

/** The narrowest and the widest a space may become, so that a line still ends where it should. */
const MIN_GAP = 0.65;
const MAX_GAP = 1.5;
/** Letters may stand this much closer together before anybody sees it. */
const TIGHTER = 0.015;

/** A letter of the same font, also when it is in the other part of it. */
const findLetter = (letter: string, op: TextOp, fonts: PageText["fonts"]) => {
  for (const [name, font] of [[op.fontName, op.font] as const, ...fonts]) {
    const code = font.family === op.font.family ? font.used.get(letter) : undefined;
    if (code !== undefined) return { name, font, code };
  }
  return null;
};

/** Makes the letters of the second font as wide as those of the first one usually are. */
const spareStretch = (font: Font, spare: SpareFont) => {
  const both = [...font.used].filter(([letter]) => /\p{Ll}/u.test(letter) && spare.has(letter));
  if (both.length < 5) return 1;
  const own = both.reduce((sum, [, code]) => sum + font.width(code), 0);
  return Math.min(1.25, Math.max(0.85, own / both.reduce((sum, [letter]) => sum + spare.width(letter, 1000), 0)));
};

export class PdfText {
  private readonly pages: PageText[];

  constructor(private readonly lib: Lib, private readonly pdf: PDFDocument) {
    const reader = new Reader(lib, pdf);
    // Every page is read first: a letter that is missing on this page may be drawn on another one.
    this.pages = pdf.getPages().map((page) => reader.page(page));
  }

  /** Finds the letters of a piece of text on its page. */
  private find({ item, page }: TextPlace): (number | null)[] | null {
    const { glyphs } = this.pages[page - 1];
    for (let first = 0; first < glyphs.length; first++) {
      if (Math.abs(glyphs[first].x - item.x) > 0.4 || Math.abs(glyphs[first].y - item.y) > 0.4) continue;
      const found: (number | null)[] = [];
      let next = first;
      let at = 0;
      while (at < item.text.length) {
        if (!item.text[at].trim()) { found[at++] = null; continue; }
        while (next < glyphs.length && glyphs[next].isSpace) next++;
        const letters = glyphs[next]?.text;
        if (!letters || !item.text.startsWith(letters, at)) break;
        for (let k = 0; k < letters.length; k++) found[at++] = next;
        next++;
      }
      if (at >= item.text.length) return found;
    }
    return null;
  }

  /** The corrected lines of one paragraph, or null when it cannot be found on the page. */
  private linesOf({ text, places, changes }: TextEdit): Line[] | null {
    const known = new Map<TextPlace["item"], (number | null)[] | null>();
    const lineAt: number[] = [];
    const glyphAt: (number | null)[] = [];
    const lines: Line[] = [];
    let last: Glyph | null = null;
    let lastPage = 0;
    for (let i = 0; i < text.length; i++) {
      const place = places[i];
      glyphAt[i] = null;
      if (place && text[i].trim()) {
        if (!known.has(place.item)) known.set(place.item, this.find(place));
        const index = known.get(place.item)?.[place.at];
        if (index === undefined || index === null) return null;
        const glyph = this.pages[place.page - 1].glyphs[index];
        if (!last || lastPage !== place.page || Math.abs(last.y - glyph.y) > Math.max(last.size, glyph.size) * 0.4) {
          lines.push({ page: place.page, letters: [], removed: new Set(), ids: new Set() });
        }
        [last, lastPage] = [glyph, place.page];
        glyphAt[i] = index;
      }
      lineAt[i] = Math.max(0, lines.length - 1);
    }
    if (!lines.length) return null;

    const keep = (from: number, to: number) => {
      for (let i = from; i < to; i++) {
        const { letters } = lines[lineAt[i]];
        const glyph = glyphAt[i];
        if (glyph === null) letters.push({ isNew: " " });
        // Two letters can be drawn as one sign.
        else if (letters[letters.length - 1]?.glyph !== glyph) letters.push({ glyph });
      }
    };
    let done = 0;
    for (const { id, start, end, replacement } of [...changes].sort((a, b) => a.start - b.start)) {
      const old = text.slice(start, end);
      let front = 0;
      while (front < old.length && front < replacement.length && old[front] === replacement[front]) front++;
      let back = 0;
      while (back < old.length - front && back < replacement.length - front && old[old.length - 1 - back] === replacement[replacement.length - 1 - back]) back++;
      const [from, to] = [start + front, end - back];
      keep(done, from);
      const added = replacement.slice(front, replacement.length - back);
      let at = -1;
      for (let i = from; i < to; i++) {
        const line = lines[lineAt[i]];
        line.ids.add(id);
        const glyph = glyphAt[i];
        if (line.letters[line.letters.length - 1]?.isNew !== CUT) line.letters.push({ isNew: CUT });
        if (glyph === null) continue;
        if (this.pages[line.page - 1].glyphs[glyph].text.length > 1) return null;
        line.removed.add(glyph);
        if (at < 0) at = lineAt[i];
      }
      if (at < 0) at = lineAt[from > 0 ? from - 1 : 0];
      const line = lines[at];
      line.ids.add(id);
      line.letters.push({ isNew: CUT });
      for (const letter of added) line.letters.push({ isNew: letter.trim() ? letter : " " });
      done = to;
    }
    keep(done, text.length);
    return lines.filter((line) => line.ids.size);
  }

  /** Decides where every letter of the corrected line stands. */
  private place(line: Line, spare: SpareFonts | null): Placed | null {
    const { glyphs, ops, rows, edges, unknown } = this.pages[line.page - 1];
    const own = new Set<number>(line.removed);
    for (const { glyph } of line.letters) if (glyph !== undefined) own.add(glyph);
    const before = [...own].sort((a, b) => glyphs[a].x - glyphs[b].x);
    if (!before.length) return null;
    const start = glyphs[before[0]].x;
    const lastGlyph = glyphs[before[before.length - 1]];
    const end = lastGlyph.x + lastGlyph.width;
    const { y, size } = glyphs[before[0]];
    if (unknown.some((one) => one.x > start && Math.abs(one.y - y) < size * 0.8)) return null;

    // Distances between the words of this line, for the places where one is new.
    const right = new Map<number, number>();
    before.slice(1).forEach((glyph, i) => right.set(before[i], glyphs[glyph].x - glyphs[before[i]].x - glyphs[before[i]].width));
    const gaps = [...right.values()].filter((gap) => gap > size * 0.12 && gap < size * 2.2).sort((a, b) => a - b);
    const space = gaps.length ? gaps[Math.floor((gaps.length - 1) / 2)] : size * 0.25;

    interface Step { letter: Letter; gap: number; isFlexible: boolean; isNewGap: boolean; width: number }
    const steps: Step[] = [];
    let spaces = 0;
    let isTouched = false;
    let lastKept: number | null = null;
    /** The letter whose font a new one takes. */
    const model = (index: number) => {
      const next = line.letters.slice(index).find((l) => l.glyph !== undefined)?.glyph;
      const gone = [...line.removed].find((g) => (lastKept === null || glyphs[g].x > glyphs[lastKept].x) && (next === undefined || glyphs[g].x < glyphs[next].x));
      return gone ?? lastKept ?? next ?? before[0];
    };
    for (const [index, letter] of line.letters.entries()) {
      if (letter.isNew === CUT) { isTouched = true; continue; }
      if (letter.isNew === " ") { spaces++; continue; }
      if (letter.glyph !== undefined) {
        const gap = !steps.length ? 0 : !isTouched && lastKept !== null ? right.get(lastKept) ?? 0 : spaces ? space : 0;
        steps.push({ letter, gap, isFlexible: spaces > 0 && steps.length > 0, isNewGap: isTouched, width: glyphs[letter.glyph].width });
        lastKept = letter.glyph;
        isTouched = false;
      } else {
        const op = ops[glyphs[model(index)].op];
        const width = this.widthOf(letter.isNew, op, this.pages[line.page - 1].fonts, spare);
        if (width === null) return null;
        steps.push({ letter, gap: spaces && steps.length ? space : 0, isFlexible: spaces > 0 && steps.length > 0, isNewGap: true, width });
      }
      spaces = 0;
    }

    // Everything else on this height: it shows how far the line may reach.
    const beside = glyphs.map((_, i) => i).filter((i) => !own.has(i) && Math.abs(glyphs[i].y - y) < size * 0.8);
    const obstacle = Math.min(Infinity, ...beside.filter((i) => !glyphs[i].isSpace && glyphs[i].x > end + size * 0.3).map((i) => glyphs[i].x));
    const edge = Math.max(...rows.map((row) => row.end));
    const column = edges.find((one) => one > end - 0.8);
    const total = steps.reduce((sum, step) => sum + step.gap + step.width, 0);
    const flexible = steps.reduce((sum, step) => sum + (step.isFlexible ? step.gap : 0), 0);
    const isJustified = column !== undefined && Math.abs(end - column) < 0.8;

    // Numbers and dates in a column often end at the same place. Such a line grows to the left.
    const others = rows.filter((row) => Math.abs(row.y - y) > size);
    const isColumn =
      beside.some((i) => !glyphs[i].isSpace && glyphs[i].x < start - size) &&
      others.some((row) => Math.abs(row.end - end) < 0.5) && !others.some((row) => Math.abs(row.start - start) < 0.5);

    let stretch = 1;
    let tighter = 0;
    if (!isColumn) {
      // A line that is too long gets narrower spaces first. The edge of its column may be a wrong guess, that of the page is not.
      const room = flexible * (1 - MIN_GAP);
      const fits = [column ?? edge, edge].some((right) => {
        const over = start + total - Math.max(end, Math.min(right, obstacle - size * 0.5));
        stretch = !flexible ? 1 : over > 0 ? 1 - Math.min(over, room) / flexible : isJustified ? Math.min(MAX_GAP, 1 - over / flexible) : 1;
        tighter = over > room ? (over - room) / total : 0;
        return tighter <= TIGHTER;
      });
      if (!fits) return null;
    }

    const placed: Placed = { x: new Map(), removed: new Set(line.removed), added: new Map() };
    const width = steps.reduce((sum, step) => sum + step.gap * (step.isFlexible ? stretch : 1) + step.width, 0);
    const from = isColumn ? end - width : start;
    let x = from;
    let anchor: number | null = null;
    /** Letters behind which the old spaces are gone and new ones are written. */
    const renewed = new Set<number>();
    for (const [index, { letter, gap, isFlexible, isNewGap, width }] of steps.entries()) {
      const distance = gap * (isFlexible ? stretch : 1);
      const at = from + (x + distance - from) * (1 - tighter);
      const next = steps.slice(index).find((step) => step.letter.glyph !== undefined)?.letter.glyph;
      // A new letter stands in the command of the letter it replaces, so that it gets its font and its color.
      const gone = before.find((g) => line.removed.has(g) && (anchor === null || glyphs[g].x > glyphs[anchor].x) && (next === undefined || glyphs[g].x < glyphs[next].x));
      const add = (text: string, x: number) => {
        const host = gone ?? anchor ?? next!;
        const list = placed.added.get(host) ?? { before: gone === undefined && anchor === null, letters: [] };
        list.letters.push({ text, x });
        placed.added.set(host, list);
      };
      if (isNewGap && isFlexible) add(" ", from + (x - from) * (1 - tighter));
      if (letter.glyph === undefined) add(letter.isNew, at);
      else {
        if (isNewGap && anchor !== null) renewed.add(anchor);
        placed.x.set((anchor = letter.glyph), at);
      }
      x += distance + width;
    }

    // Spaces and small signs between the letters go along with the letter before them.
    const kept = [...placed.x.keys()].sort((a, b) => glyphs[a].x - glyphs[b].x);
    for (const i of beside) {
      const glyph = glyphs[i];
      if (glyph.x < start - 0.1 || glyph.x > end + size * 0.3) continue;
      const left = kept.filter((k) => glyphs[k].x <= glyph.x).pop();
      const next = before.find((b) => glyphs[b].x > glyph.x);
      const isAtChange = [left, next].some((k) => k !== undefined && line.removed.has(k)) || left === undefined || renewed.has(left) || (next !== undefined && !placed.x.has(next));
      if (glyph.isSpace && isAtChange) { placed.removed.add(i); continue; }
      if (next === undefined && glyph.isSpace) placed.x.set(i, glyph.x + from + (x - from) * (1 - tighter) - end);
      else if (left !== undefined) placed.x.set(i, glyph.x + placed.x.get(left)! - glyphs[left].x);
    }
    return placed;
  }

  private widthOf(letter: string, op: TextOp, fonts: PageText["fonts"], spare: SpareFonts | null): number | null {
    const own = findLetter(letter, op, fonts);
    if (own) return (own.font.width(own.code) / 1000) * op.fontSize * op.stretch * op.scale;
    // A letter without serifs inside a word with serifs would be seen. A comma would not.
    const other = spare?.[op.font.bold ? "bold" : "regular"];
    if (!other?.has(letter) || (op.font.serif && /[\p{L}\d]/u.test(letter))) return null;
    return other.width(letter, op.fontSize) * spareStretch(op.font, other) * op.stretch * op.scale;
  }

  /** Whether a correction needs a letter that the file does not hold. */
  needsSpare(edits: TextEdit[]): boolean {
    return edits.some((edit) => this.linesOf(edit)?.some((line) => !this.place(line, null)));
  }

  /** Writes the corrections into the pages. The answer holds those that could not be written. */
  write(edits: TextEdit[], spare: SpareFonts | null): Set<number> {
    const failed = new Set<number>();
    const all = edits.map((edit) => ({ edit, ids: edit.changes.map((change) => change.id) }));
    const work = new Map<number, Placed[]>();
    for (const { edit } of all) {
      let changes = edit.changes;
      for (;;) {
        const lines = changes.length ? this.linesOf({ ...edit, changes }) : [];
        if (!lines) { changes.forEach((change) => failed.add(change.id)); break; }
        const placed = lines.map((line) => ({ line, placed: this.place(line, spare) }));
        const wrong = new Set(placed.filter((one) => !one.placed).flatMap((one) => [...one.line.ids]));
        if (!wrong.size) {
          for (const one of placed) work.set(one.line.page, [...(work.get(one.line.page) ?? []), one.placed!]);
          break;
        }
        // The marks stand where the words were, so a line is either corrected as a whole or marked as a whole.
        for (const { line } of placed) if ([...line.ids].some((id) => wrong.has(id))) line.ids.forEach((id) => wrong.add(id));
        wrong.forEach((id) => failed.add(id));
        changes = changes.filter((change) => !wrong.has(change.id));
      }
    }
    for (const [page, placed] of work) this.rewrite(page, placed, spare);
    return failed;
  }

  private rewrite(number: number, all: Placed[], spare: SpareFonts | null) {
    const { source, ops, glyphs, fonts } = this.pages[number - 1];
    const page = this.pdf.getPages()[number - 1];
    const x = new Map(all.flatMap((one) => [...one.x]));
    const removed = new Set(all.flatMap((one) => [...one.removed]));
    const added = new Map(all.flatMap((one) => [...one.added]));
    const names = new Map<SpareFont, string>();
    let out = "";
    let done = 0;
    for (const op of ops) {
      if (!op.glyphs.some((i) => removed.has(i) || added.has(i) || (x.has(i) && Math.abs(x.get(i)! - glyphs[i].x) > 0.001))) continue;
      const { font, fontSize, charSpace, wordSpace, stretch } = op;
      const digits = font.bytes * 2;
      let commands = op.before;
      let list = "";
      let pen = 0;
      const flush = () => { if (list) commands += `[${list}] TJ `; list = ""; };
      const moveTo = (target: number) => {
        const amount = (-(target - pen) * 1000) / (fontSize * stretch);
        if (Math.abs(amount) < 0.05) return;
        list += amount.toFixed(3);
        pen = target;
      };
      const put = (code: number, at: number) => {
        moveTo((at - op.x) / op.scale);
        list += `<${code.toString(16).padStart(digits, "0")}>`;
        pen += ((font.width(code) / 1000) * fontSize + charSpace + (font.bytes === 1 && code === 32 ? wordSpace : 0)) * stretch;
      };
      const putNew = (letter: string, at: number) => {
        const found = findLetter(letter, op, fonts);
        if (found?.font === font) return put(found.code, at);
        if (found) {
          moveTo((at - op.x) / op.scale);
          flush();
          commands += `/${found.name} ${fontSize} Tf <${found.code.toString(16).padStart(found.font.bytes * 2, "0")}> Tj /${op.fontName} ${fontSize} Tf `;
          pen += ((found.font.width(found.code) / 1000) * fontSize + charSpace + (found.font.bytes === 1 && found.code === 32 ? wordSpace : 0)) * stretch;
          return;
        }
        // Without a sign for it, a space is simply a distance.
        const other = spare?.[font.bold ? "bold" : "regular"];
        if (letter === " " || !other) return;
        moveTo((at - op.x) / op.scale);
        flush();
        if (!names.has(other)) names.set(other, other.addTo(page));
        const own = stretch * spareStretch(font, other);
        commands += `/${names.get(other)} ${fontSize} Tf ${(own * 100).toFixed(2)} Tz ${other.encode(letter)} Tj /${op.fontName} ${fontSize} Tf ${stretch * 100} Tz `;
        pen += (other.width(letter, fontSize) + charSpace) * own;
      };
      for (const i of op.glyphs) {
        const extra = added.get(i);
        if (extra?.before) extra.letters.forEach((letter) => putNew(letter.text, letter.x));
        if (!removed.has(i)) put(glyphs[i].code, x.get(i) ?? glyphs[i].x);
        if (extra && !extra.before) extra.letters.forEach((letter) => putNew(letter.text, letter.x));
      }
      // What comes next on the page starts where it always did.
      moveTo(op.end);
      flush();
      out += source.slice(done, op.from) + commands;
      done = op.to;
    }
    // Whatever the page leaves behind must not move the marks that are drawn on it later.
    out = `q\n${out}${source.slice(done)}\nQ\n`;
    const bytes = Uint8Array.from(out, (sign) => sign.charCodeAt(0));
    page.node.set(this.lib.PDFName.of("Contents"), this.pdf.context.obj([this.pdf.context.register(this.pdf.context.flateStream(bytes))]));
  }
}
