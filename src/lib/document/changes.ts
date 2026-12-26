import { diffTexts, type Change } from "@/lib/textDiff";

/** One correction inside a document. `block` is the paragraph; `start` and `end` are places in its text. */
export interface DocumentChange extends Change {
  block: number;
}

const digits = (s: string) => s.replace(/\D/g, "");
const isAddress = (s: string) => /@|:\/\/|www\./i.test(s);

/** Numbers, e-mails and links are never changed, whatever the corrector answers. */
export const touchesData = ({ original, corrected }: Pick<Change, "original" | "corrected">) =>
  digits(original) !== digits(corrected) || isAddress(original + corrected);

/**
 * A difference that a reader of pictures makes and not the writer: a capital, a point where a comma stands,
 * a Latin letter. On photos and scans such a difference is not shown as a mistake.
 */
export const isReadersMistake = ({ original, corrected, kind }: Pick<Change, "original" | "corrected" | "kind">) => {
  if (kind === "letters" || kind === "case") return true;
  const marks = (text: string) => text.replace(/[\p{L}\d\s]/gu, "");
  return kind === "punctuation" && marks(original).length > 0;
};

export interface DocumentDiff {
  changes: DocumentChange[];
  /** Paragraphs that came back as a different text and were left as the user wrote them. */
  skipped: number;
}

/**
 * Compares every paragraph with its corrected version.
 *
 * Two promises are kept here and not left to the language model: numbers, e-mails and links never change,
 * and a paragraph that comes back as a different text stays as the user wrote it.
 */
export const findDocumentChanges = (blocks: string[], corrected: (string | undefined)[]): DocumentDiff => {
  const changes: DocumentChange[] = [];
  let skipped = 0;
  blocks.forEach((text, block) => {
    const next = corrected[block];
    if (next === undefined || next === text) return;
    const diff = diffTexts(text, next);
    if (diff.rewritten) { skipped++; return; }
    for (const change of diff.changes) {
      if (touchesData(change)) continue;
      changes.push({ ...change, id: changes.length, block });
    }
  });
  return { changes, skipped };
};

/** What has to be written instead of [start, end). An added word brings its own space. */
export const replacementOf = ({ start, end, corrected }: DocumentChange) =>
  start < end ? corrected : start === 0 ? `${corrected} ` : ` ${corrected}`;

export const applyChanges = (blocks: string[], changes: DocumentChange[]): string[] => {
  const out = [...blocks];
  // From the last change to the first, so that the earlier positions stay valid.
  for (let i = changes.length - 1; i >= 0; i--) {
    const change = changes[i];
    const text = out[change.block];
    out[change.block] = text.slice(0, change.start) + replacementOf(change) + text.slice(change.end);
  }
  return out;
};
