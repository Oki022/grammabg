import type { Language } from "@/i18n/languages";

/** Which text a piece belongs to. The line of the comparison turns the one away and the other in. */
export type Side = "before" | "after";

/** A piece of text that turns as a whole when the line passes it. */
export const Flip = ({ side, className = "", children }: { side: Side; className?: string; children: React.ReactNode }) => (
  <span data-flip={side} className={`inline-block ${className}`}>{children}</span>
);

/** The pieces between which a line may break. Chinese has no spaces, but a punctuation mark may not begin a line. */
const pieces = (text: string, language: Language): string[] =>
  language === "zh"
    ? text.match(/\s+|\p{Script=Han}\p{P}*|[^\s\p{Script=Han}]+/gu) ?? []
    : text.split(/(\s+)/);

/** A sentence whose letters turn one after the other. Arabic letters are joined, so there a word turns in one piece. */
export const FlipText = ({ text, side, language }: { text: string; side: Side; language: Language }) => (
  <>
    {pieces(text, language).map((piece, i) =>
      !piece.trim() ? " " : (
        <span key={i} className="inline-block whitespace-nowrap">
          {(language === "ar" || language === "zh" ? [piece] : Array.from(piece)).map((part, k) => <Flip key={k} side={side}>{part}</Flip>)}
        </span>
      ),
    )}
  </>
);
