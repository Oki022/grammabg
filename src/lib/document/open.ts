import { findDocumentChanges, isReadersMistake, type DocumentChange, type DocumentDiff } from "./changes";
import { PAGE_CHARS } from "@/lib/plans";
import { checkDocument, type CheckReport } from "./checks";
import type { WordFile } from "./docx";
import { applyEdits, toOpened } from "./edits";
import type { PdfFile } from "./pdf";

export type OpenDocument = { kind: "docx"; file: WordFile } | { kind: "pdf"; file: PdfFile };
export type DocumentKind = OpenDocument["kind"];

const ENDINGS = /\.(docx|pdf|jpe?g|png|webp|heic|heif)$/i;

export const isPicture = (file: File) => file.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);

/** Photos of a page are opened as a PDF: the corrections are written on them in the same way. */
export const kindOf = (file: File): DocumentKind | null => {
  const name = file.name.toLowerCase();
  return name.endsWith(".docx") ? "docx" : name.endsWith(".pdf") || isPicture(file) ? "pdf" : null;
};

/** Opens a document. Several files are only possible when they are photos: then each one is a page. */
export const openDocument = async (
  files: File | File[],
  onProgress?: (page: number, total: number) => void,
): Promise<OpenDocument> => {
  const [file, ...others] = [files].flat();
  if (kindOf(file) === "pdf") {
    const { PdfFile } = await import("./pdf");
    const data = isPicture(file) ? await (await import("./pictures")).photosToPdf([file, ...others]) : await file.arrayBuffer();
    return { kind: "pdf", file: await PdfFile.open(data, onProgress) };
  }
  const { WordFile } = await import("./docx");
  return { kind: "docx", file: await WordFile.open(await file.arrayBuffer()) };
};

export interface OpenDocumentDiff extends DocumentDiff {
  /** Corrections that were left out, because the word on the picture may be read wrong. */
  unclear: number;
}

/** The corrections of a document. In a photo nothing is corrected that cannot be read clearly. */
export const findChanges = (doc: OpenDocument, corrected: (string | undefined)[]): OpenDocumentDiff => {
  const diff = findDocumentChanges(doc.file.blocks, corrected);
  if (doc.kind !== "pdf" || !doc.file.scannedPages.size) return { ...diff, unclear: 0 };
  const { file } = doc;
  const changes = diff.changes.filter((change) => !file.isScanned(change.block) || !isReadersMistake(change));
  const clear = changes.filter(({ block, start, end }) => !file.isUnclear(block, start, end));
  return { changes: clear, skipped: diff.skipped, unclear: changes.length - clear.length };
};

/** Checks the document as it reads with the user's edits. The places are those of the text as it was opened. */
export const checkOpenDocument = (doc: OpenDocument, edits: DocumentChange[] = []): CheckReport => {
  const { blocks, tables } = applyEdits(doc.file.blocks, doc.file.tables, edits);
  const found = checkDocument(blocks, tables);
  const report = {
    ...found,
    findings: found.findings.map((finding) => {
      // A table cell is checked without the spaces around it.
      const start = Math.max(finding.start, blocks[finding.block]?.indexOf(finding.text, finding.start) ?? 0);
      return toOpened({ ...finding, start, end: start + finding.text.length }, edits);
    }),
  };
  if (doc.kind !== "pdf") return report;
  return { ...report, findings: report.findings.filter(({ block, start, end }) => !doc.file.isUnclear(block, start, end)) };
};

export const countPages = (blocks: string[]) =>
  Math.max(1, Math.ceil(blocks.reduce((sum, text) => sum + text.length, 0) / PAGE_CHARS));

export const baseName = (fileName: string) => fileName.replace(ENDINGS, "");
