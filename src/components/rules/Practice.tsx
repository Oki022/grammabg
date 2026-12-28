import { useMemo, useState } from "react";
import MistakeTask from "@/components/profile/MistakeTask";
import { Button } from "@/components/ui/button";
import { RULES_TEXT as text, type Rule } from "@/content/rules";
import { findMistakes } from "@/lib/mistakes";
import { cn } from "@/lib/utils";

/** The sentences of a rule, one after the other. */
const Practice = ({ rule }: { rule: Rule }) => {
  const words = useMemo(() => rule.practice.flatMap((pair) => findMistakes([pair])), [rule]);
  const [at, setAt] = useState(0);
  const word = words[at];

  return (
    <section aria-labelledby="practice" className="rounded-2xl border border-border bg-card p-5 shadow-card-premium sm:p-7">
      <div className="mb-5 flex items-center justify-between gap-4">
        <h2 id="practice" className="text-xl font-bold tracking-tight">{text.practice}</h2>
        <div className="flex gap-1.5" aria-hidden>
          {words.map((_, i) => <span key={i} className={cn("h-2 w-6 rounded-full transition-colors", i < at ? "bg-primary" : i === at ? "bg-primary/40" : "bg-muted")} />)}
        </div>
      </div>
      {word ? (
        <MistakeTask key={at} word={word} onNext={() => setAt(at + 1)} />
      ) : (
        <div aria-live="polite">
          <p className="text-lg font-semibold">{text.done}</p>
          <Button variant="outline" className="mt-4" onClick={() => setAt(0)}>{text.again}</Button>
        </div>
      )}
    </section>
  );
};

export default Practice;
