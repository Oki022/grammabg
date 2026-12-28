import type { DocumentChange } from "@/lib/document/changes";
import type { Finding } from "@/lib/document/checks";

export interface PageViewProps {
  changes: DocumentChange[];
  reverted: ReadonlySet<number>;
  findings: Finding[];
  /** Shows the document as it was uploaded, with the mistakes marked. */
  showOriginal: boolean;
  activeId: number | null;
  /** A correction was clicked on the page. The card opens beside the element. */
  onSelect: (id: number, element: Element) => void;
  onSelectFinding: (index: number, element: Element) => void;
  onError: () => void;
}

/** What the list beside the page can ask from the page. */
export interface PageViewHandle {
  showChange: (id: number) => Element | undefined;
  showFinding: (index: number) => Element | undefined;
}

export const PAGE_GAP = 16;
/** Marks appear one after the other, but nobody waits longer than a second for the last one. */
export const markDelay = (index: number) => `${Math.min(index, 16) * 55}ms`;
