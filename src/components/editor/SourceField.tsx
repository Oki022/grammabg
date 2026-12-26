import { forwardRef } from "react";
import { cn } from "@/lib/utils";
import type { Part } from "@/lib/textDiff";

const TEXT = "col-start-1 row-start-1 w-full whitespace-pre-wrap break-words p-0 text-base leading-7 md:text-[17px] md:leading-8";

interface Props extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  value: string;
  /** The same text split into parts, with the corrected words marked. */
  parts?: Part[];
  activeId: number | null;
}

/**
 * A textarea that grows with its text and can underline words.
 * The copy under it has the same text and the same letters, so the marks sit exactly behind the words.
 */
const SourceField = forwardRef<HTMLTextAreaElement, Props>(({ value, parts, activeId, className, dir, ...props }, ref) => (
  <div className="grid min-h-full">
    <div aria-hidden="true" dir={dir} className={cn(TEXT, "pointer-events-none select-none text-transparent")}>
      {(parts ?? [{ text: value }]).map(({ text, change }, i) =>
        change ? (
          <span key={i} className={cn("source-mark", change.id === activeId && "source-mark-active")}>{text}</span>
        ) : (
          <span key={i}>{text}</span>
        ),
      )}
      {"\u200b"}
    </div>
    <textarea
      ref={ref}
      dir={dir}
      value={value}
      className={cn(TEXT, "relative resize-none overflow-hidden bg-transparent placeholder:text-muted-foreground/70 focus:outline-none", className)}
      {...props}
    />
  </div>
));
SourceField.displayName = "SourceField";

export default SourceField;
