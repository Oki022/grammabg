import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";
import { isRight, type Mistake } from "@/lib/mistakes";
import { cn } from "@/lib/utils";

/** How long the right word stays before the next one comes. */
const NEXT_AFTER = 1300;

type Status = "asking" | "wrong" | "shown" | "right";

interface TaskProps {
  word: Mistake;
  onRight?: (word: Mistake) => void;
  onWrong?: () => void;
  onNext: () => void;
}

/** The sentence with the wrong word in it, ready to be corrected. */
const MistakeTask = ({ word, onRight, onWrong, onNext }: TaskProps) => {
  const { t } = useLanguage();
  const m = t.profile.mistakes;
  const [answer, setAnswer] = useState(word.original);
  const [status, setStatus] = useState<Status>("asking");
  const field = useRef<HTMLInputElement>(null);
  const next = useRef(onNext);
  next.current = onNext;

  useEffect(() => {
    if (status !== "right") return;
    const timer = setTimeout(() => next.current(), NEXT_AFTER);
    return () => clearTimeout(timer);
  }, [status]);

  const check = (event: FormEvent) => {
    event.preventDefault();
    if (status === "right") return;
    if (status === "shown") { onNext(); return; }
    if (isRight(answer, word)) {
      setStatus("right");
      onRight?.(word);
    } else {
      setStatus("wrong");
      onWrong?.();
    }
  };

  /** Many keyboards have no "ѝ", so a button writes it where the cursor stands. */
  const insertLetter = () => {
    const input = field.current;
    if (!input) return;
    input.setRangeText("ѝ", input.selectionStart ?? answer.length, input.selectionEnd ?? answer.length, "end");
    setAnswer(input.value);
    setStatus("asking");
    input.focus();
  };

  const isOpen = status === "asking" || status === "wrong";
  return (
    <form onSubmit={check} noValidate>
      <p className="text-sm font-semibold">{m.task}</p>
      <p lang="bg" dir="ltr" className="mt-3 text-pretty lg:min-h-[5.25rem] text-xl leading-[2.1]">
        {word.before}
        {isOpen ? (
          <input
            ref={field}
            value={answer}
            onChange={(event) => { setAnswer(event.target.value); setStatus("asking"); }}
            aria-label={m.task}
            aria-invalid={status === "wrong"}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            style={{ width: `calc(${Math.max(answer.length, word.original.length, 3) + 1}ch + 1rem)` }}
            className={cn(
              "h-10 max-w-full rounded-lg border bg-background px-2 font-semibold focus:outline-none focus:ring-2 focus:ring-ring",
              status === "wrong" ? "border-destructive" : "border-input",
            )}
          />
        ) : (
          <span className="rounded bg-[hsl(152_62%_86%)] px-1 py-0.5 font-semibold text-accent-foreground dark:bg-[hsl(152_55%_22%)]">{word.corrected}</span>
        )}
        {word.after}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="submit" disabled={status === "right"}>{status === "shown" ? m.next : m.check}</Button>
        {isOpen && <Button type="button" variant="ghost" onClick={() => setStatus("shown")}>{m.show}</Button>}
        {isOpen && word.corrected.includes("ѝ") && <Button type="button" variant="outline" lang="bg" onClick={insertLetter}>ѝ</Button>}
      </div>
      <div aria-live="polite" className="mt-4 min-h-12 text-sm">
        {status !== "asking" && (
          <p className={cn("font-semibold", status === "right" && "text-primary", status === "wrong" && "text-destructive dark:text-[#ff8f86]")}>
            {status === "right" ? m.right : status === "wrong" ? m.wrong : m.answer}
          </p>
        )}
        {status !== "asking" && <p className="text-muted-foreground">{t.editor.kinds[word.kind].rule}</p>}
      </div>
    </form>
  );
};

export default MistakeTask;
