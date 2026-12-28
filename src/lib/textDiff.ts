/**
 * Word-level comparison of the user's text and the corrected text.
 *
 * The corrector returns the whole corrected text, not positions, so the marks
 * in the editor come from comparing the two texts here. The kind of each
 * change is read from the two words themselves, never guessed by the model.
 */

export type ChangeKind =
  | "punctuation"
  | "case"
  | "spacing"
  | "letters"
  | "fullArticle"
  | "shortArticle"
  | "ending"
  | "spelling"
  | "added"
  | "removed"
  | "word";

export interface Change {
  id: number;
  original: string;
  corrected: string;
  kind: ChangeKind;
  /** Where the original words stand in the original text. Equal numbers mean that a word was added there. */
  start: number;
  end: number;
}

export interface Part {
  text: string;
  change?: Change;
}

export interface TextDiff {
  original: Part[];
  corrected: Part[];
  changes: Change[];
  /** The text was translated or fully rewritten, so single marks would only be noise. */
  rewritten: boolean;
}

interface Word {
  text: string;
  start: number;
  end: number;
}

interface Chunk {
  a: [number, number];
  b: [number, number];
}

const MAX_EDITS = 2000;
const MIN_KEPT_SHARE = 0.4;

const splitWords = (text: string): Word[] =>
  Array.from(text.matchAll(/\S+/g), (m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));

const lettersOf = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, "");
const wordsOnly = (s: string) => s.replace(/[^\p{L}\p{N}\s-]+/gu, "").replace(/\s+/g, " ").trim();

const editDistance = (x: string, y: string): number => {
  let row = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    for (let j = 1; j <= y.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[y.length];
};

/** Latin letters that look exactly like Cyrillic ones. */
const LOOKALIKES: Record<string, string> = {
  a: "а", c: "с", e: "е", o: "о", p: "р", x: "х", y: "у",
  A: "А", B: "В", C: "С", E: "Е", H: "Н", K: "К", M: "М", O: "О", P: "Р", T: "Т", X: "Х",
};
export const toCyrillicLookalikes = (s: string) => s.replace(/[a-zA-Z]/g, (letter) => LOOKALIKES[letter] ?? letter);

const isSimilar = (x: string, y: string): boolean => {
  const a = lettersOf(x).toLowerCase();
  const b = lettersOf(y).toLowerCase();
  if (!a || !b) return a === b;
  return editDistance(a, b) <= Math.max(1, Math.floor(Math.max(a.length, b.length) * 0.4));
};

/** Myers' shortest edit script. Returns the pairs of equal words, or null when the texts have too little in common. */
const matchWords = (a: Word[], b: Word[]): [number, number][] | null => {
  const n = a.length;
  const m = b.length;
  const max = Math.min(n + m, MAX_EDITS);
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];

  for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]);
      let x = down ? v[offset + k + 1] : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x].text === b[y].text) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) return backtrack(trace, d, n, m, offset);
    }
  }
  return null;
};

const backtrack = (trace: Int32Array[], edits: number, n: number, m: number, offset: number) => {
  const pairs: [number, number][] = [];
  let x = n;
  let y = m;
  for (let d = edits; d >= 0; d--) {
    const v = trace[d];
    const k = x - y;
    const down = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]);
    const prevK = down ? k + 1 : k - 1;
    const prevX = d === 0 ? 0 : v[offset + prevK];
    const prevY = d === 0 ? 0 : prevX - prevK;
    while (x > prevX && y > prevY) {
      x--;
      y--;
      pairs.push([x, y]);
    }
    x = prevX;
    y = prevY;
  }
  return pairs.reverse();
};

/** Splits "Аванса Незнам" -> "Авансът Не знам" into one change per word where the words clearly belong together. */
const splitChunk = (chunk: Chunk, a: Word[], b: Word[]): Chunk[] => {
  const out: Chunk[] = [];
  const iEnd = chunk.a[1];
  const jEnd = chunk.b[1];
  let i = chunk.a[0];
  let j = chunk.b[0];
  while (i < iEnd && j < jEnd) {
    const one = isSimilar(a[i].text, b[j].text);
    const oneToTwo = j + 1 < jEnd && lettersOf(a[i].text).toLowerCase() === lettersOf(b[j].text + b[j + 1].text).toLowerCase();
    const twoToOne = i + 1 < iEnd && lettersOf(a[i].text + a[i + 1].text).toLowerCase() === lettersOf(b[j].text).toLowerCase();
    if (oneToTwo) {
      out.push({ a: [i, i + 1], b: [j, j + 2] });
      i += 1;
      j += 2;
    } else if (twoToOne) {
      out.push({ a: [i, i + 2], b: [j, j + 1] });
      i += 2;
      j += 1;
    } else if (one) {
      out.push({ a: [i, i + 1], b: [j, j + 1] });
      i += 1;
      j += 1;
    } else break;
  }
  const last = out[out.length - 1];
  if (j === jEnd && i < iEnd && last) last.a[1] = iEnd;
  else if (i < iEnd || j < jEnd) out.push({ a: [i, iEnd], b: [j, jEnd] });
  return out;
};

/** The same preposition in its short and its long form. */
const DOUBLED = ["в във", "във в", "с със", "със с"];

const classify = (original: string, corrected: string): ChangeKind => {
  if (!original) return "added";
  if (original !== corrected && toCyrillicLookalikes(original) === toCyrillicLookalikes(corrected)) return "letters";
  const before = wordsOnly(original);
  const after = wordsOnly(corrected);
  if (before === after) return "punctuation";

  const x = before.toLowerCase();
  const y = after.toLowerCase();
  if (x === y) return "case";
  if (x.replace(/[\s-]/g, "") === y.replace(/[\s-]/g, "")) return "spacing";
  if (x.endsWith(` ${y}`) || x.startsWith(`${y} `)) return "removed";
  if (y.endsWith(` ${x}`) || y.startsWith(`${x} `)) return "added";

  if (DOUBLED.includes(`${x} ${y}`)) return "spelling";
  if (!x.includes(" ") && !y.includes(" ")) {
    if (/(ът|ят)$/.test(y) && x === y.slice(0, -2) + (y.endsWith("ът") ? "а" : "я")) return "fullArticle";
    if (/(ът|ят)$/.test(x) && y === x.slice(0, -2) + (x.endsWith("ът") ? "а" : "я")) return "shortArticle";
    let same = 0;
    while (same < x.length && same < y.length && x[same] === y[same]) same++;
    const endsDiffer = same === x.length || same === y.length || x[x.length - 1] !== y[y.length - 1];
    if (same >= 3 && endsDiffer && x.length - same <= 3 && y.length - same <= 3) return "ending";
    if (isSimilar(x, y)) return "spelling";
  }
  return "word";
};

/** Letters that Bulgarian does not have. Russian and Ukrainian share enough words with it to look like a text full of mistakes. */
const FOREIGN_LETTERS = /[ыэёіїєґўјљњћђџѓќ]|ь(?!о)/i;
const MIN_FOREIGN_SHARE = 0.08;

const isTranslated = (a: { text: string }[], b: { text: string }[]) =>
  a.length > 0 &&
  a.filter(({ text }) => FOREIGN_LETTERS.test(text)).length / a.length >= MIN_FOREIGN_SHARE &&
  !b.some(({ text }) => FOREIGN_LETTERS.test(text));

export const diffTexts = (originalText: string, correctedText: string): TextDiff => {
  const a = splitWords(originalText);
  const b = splitWords(correctedText);
  const plain: TextDiff = {
    original: [{ text: originalText }],
    corrected: [{ text: correctedText }],
    changes: [],
    rewritten: true,
  };

  const pairs = isTranslated(a, b) ? null : matchWords(a, b);
  if (!pairs) return plain;

  let chunks: Chunk[] = [];
  let i = 0;
  let j = 0;
  for (const [x, y] of [...pairs, [a.length, b.length] as [number, number]]) {
    if (x > i || y > j) chunks.push({ a: [i, x], b: [j, y] });
    i = x + 1;
    j = y + 1;
  }

  // A removed word leaves nothing to mark, so the mark also takes the word next to it.
  chunks = chunks.map((c, index) => {
    if (c.b[0] !== c.b[1]) return c;
    if (c.a[1] < a.length && c.b[1] < b.length) return { a: [c.a[0], c.a[1] + 1], b: [c.b[0], c.b[1] + 1] };
    const freeWordBefore = c.b[0] > (index > 0 ? chunks[index - 1].b[1] : 0);
    return freeWordBefore ? { a: [c.a[0] - 1, c.a[1]], b: [c.b[0] - 1, c.b[1]] } : c;
  });
  chunks = chunks.flatMap((c) => splitChunk(c, a, b)).filter((c) => c.b[0] !== c.b[1]);

  const longest = Math.max(a.length, b.length);
  const recognised =
    pairs.length +
    chunks.filter((c) => isSimilar(a.slice(...c.a).map((w) => w.text).join(""), b.slice(...c.b).map((w) => w.text).join("")))
      .reduce((sum, c) => sum + (c.b[1] - c.b[0]), 0);
  if (longest > 0 && recognised / longest < MIN_KEPT_SHARE) return plain;

  const changes: Change[] = [];
  const original: Part[] = [];
  const corrected: Part[] = [];
  let atA = 0;
  let atB = 0;
  const push = (list: Part[], text: string, change?: Change) => {
    if (text) list.push(change ? { text, change } : { text });
  };

  for (const c of chunks) {
    const [aFrom, aTo] = c.a[0] < c.a[1] ? [a[c.a[0]].start, a[c.a[1] - 1].end] : [atA, atA];
    const [bFrom, bTo] = [b[c.b[0]].start, b[c.b[1] - 1].end];
    const before = originalText.slice(aFrom, aTo).replace(/\s+/g, " ");
    const after = correctedText.slice(bFrom, bTo);
    const change: Change = {
      id: changes.length,
      original: before,
      corrected: after,
      kind: classify(before, after.replace(/\s+/g, " ")),
      start: c.a[0] < c.a[1] ? aFrom : c.a[0] > 0 ? a[c.a[0] - 1].end : 0,
      end: c.a[0] < c.a[1] ? aTo : c.a[0] > 0 ? a[c.a[0] - 1].end : 0,
    };
    changes.push(change);
    push(original, originalText.slice(atA, aFrom));
    push(original, originalText.slice(aFrom, aTo), change);
    push(corrected, correctedText.slice(atB, bFrom));
    push(corrected, after, change);
    atA = aTo;
    atB = bTo;
  }
  push(original, originalText.slice(atA));
  push(corrected, correctedText.slice(atB));

  return { original, corrected, changes, rewritten: false };
};

/** The corrected text, with the changes the user turned back restored to what they wrote. */
export const composeText = (parts: Part[], reverted: ReadonlySet<number>): string => {
  let out = "";
  let skipSpace = false;
  for (const { text, change } of parts) {
    if (change && reverted.has(change.id)) {
      out += change.original;
      skipSpace = change.original === "";
      continue;
    }
    out += skipSpace ? text.replace(/^[^\S\n]+/, "") : text;
    skipSpace = false;
  }
  return out;
};
