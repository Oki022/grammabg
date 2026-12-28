import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Mistake } from "@/lib/mistakes";
import { cn } from "@/lib/utils";
import type { Pile } from "./pilePhysics";

interface Props {
  words: Mistake[];
  /** The words that were typed correctly. They fly away. */
  gone: ReadonlySet<string>;
  activeId?: string;
  isShown: (word: Mistake) => boolean;
  onPick: (word: Mistake) => void;
  label: string;
}

export interface WordPileHandle {
  hop: (id: string) => void;
}

/** The wrong words as things that fall, pile up and can be thrown around. Without motion they are a plain list. */
const WordPile = forwardRef<WordPileHandle, Props>(({ words, gone, activeId, isShown, onPick, label }, ref) => {
  const [falls, setFalls] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const box = useRef<HTMLDivElement>(null);
  const tiles = useRef(new Map<string, HTMLElement>());
  const pile = useRef<Pile>();

  useImperativeHandle(ref, () => ({ hop: (id) => pile.current?.hop(id) }), []);

  useEffect(() => {
    if (!falls) return;
    let left = false;
    // The widths of the words are measured, so the letters have to be there.
    Promise.all([import("./pilePhysics"), document.fonts.ready]).then(([{ createPile }]) => {
      if (!left && box.current) pile.current = createPile(box.current, tiles.current);
    }).catch(() => setFalls(false));
    return () => {
      left = true;
      pile.current?.dispose();
      pile.current = undefined;
    };
  }, [falls]);

  useEffect(() => gone.forEach((id) => pile.current?.remove(id)), [gone]);

  return (
    <div
      ref={box}
      role="group"
      aria-label={label}
      lang="bg"
      dir="ltr"
      className={cn(
        "relative h-[270px] overflow-hidden rounded-xl border border-border bg-background sm:h-[320px] lg:h-full lg:min-h-[330px]",
        !falls && "flex flex-wrap content-end gap-2 p-4",
      )}
    >
      {words.map((word) => {
        const isGone = gone.has(word.id);
        const shown = isShown(word);
        return (
          <button
            key={word.id}
            ref={(element) => { if (element) tiles.current.set(word.id, element); else tiles.current.delete(word.id); }}
            type="button"
            disabled={isGone || !shown}
            aria-pressed={word.id === activeId}
            onClick={() => { if (!pile.current?.wasThrown()) onPick(word); }}
            className={cn(
              "group select-none whitespace-nowrap focus-visible:z-10 focus-visible:outline-none",
              falls && "absolute left-0 top-0 opacity-0 will-change-transform",
              isGone && (falls ? "pointer-events-none z-20" : "hidden"),
            )}
          >
            <span
              className={cn(
                "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium lg:px-4 lg:py-2 lg:text-xl shadow-sm transition-colors group-focus-visible:ring-2 group-focus-visible:ring-ring",
                isGone
                  ? "word-out border-primary bg-primary text-primary-foreground"
                  : word.id === activeId
                    ? "border-destructive bg-[hsl(0_80%_95%)] text-[hsl(0_70%_38%)] dark:bg-[hsl(0_45%_20%)] dark:text-[#ffb3ac]"
                    : "border-border bg-card text-foreground hover:border-destructive/60",
                !shown && "opacity-25",
              )}
            >
              {isGone ? word.corrected : word.original}
              {!isGone && word.times > 1 && <span className="text-xs tabular-nums text-muted-foreground">×{word.times}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
});
WordPile.displayName = "WordPile";

export default WordPile;
