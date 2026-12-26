import type { WordFile } from "./docx";
import type { PdfFile } from "./pdf";

export type OpenDocument = { kind: "docx"; file: WordFile } | { kind: "pdf"; file: PdfFile };
export type DocumentKind = OpenDocument["kind"];

/** One page is 1800 characters, the way publishers and translators count it. */
export const PAGE_CHARS = 1800;

export const kindOf = (file: File): DocumentKind | null => {
  const name = file.name.toLowerCase();
  return name.endsWith(".docx") ? "docx" : name.endsWith(".pdf") ? "pdf" : null;
};

export const openDocument = async (file: File): Promise<OpenDocument> => {
  const data = await file.arrayBuffer();
  if (kindOf(file) === "pdf") {
    const { PdfFile } = await import("./pdf");
    return { kind: "pdf", file: await PdfFile.open(data) };
  }
  const { WordFile } = await import("./docx");
  return { kind: "docx", file: await WordFile.open(data) };
};

export const countPages = (blocks: string[]) =>
  Math.max(1, Math.ceil(blocks.reduce((sum, text) => sum + text.length, 0) / PAGE_CHARS));

export const baseName = (fileName: string) => fileName.replace(/\.(docx|pdf)$/i, "");
