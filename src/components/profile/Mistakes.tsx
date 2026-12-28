import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";
import type { HistoryItem } from "@/lib/history";
import { COMMON_MISTAKES, findMistakes, isRight, readLearned, saveLearned, type Mistake } from "@/lib/mistakes";
import type { ChangeKind } from "@/lib/textDiff";
import { cn } from "@/lib/utils";
import WordPile, { type WordPileHandle } from "./WordPile";

/** As many words as the box has room for. */
const MAX_WORDS = window.matchMedia("(min-width: 1024px)").matches ? 32 : 14;
/** How long the right word stays before the next one comes. */
const NEXT_AFTER = 1300;

type Status = "asking" | "wrong" | "shown" | "right";

/** The pile of the user's own mistakes. A word that they type correctly leaves it. */
const Mistakes = ({ items }: { items: HistoryItem[] }) => {
  const { t, count } = useLanguage();
  const m = t.profile.mistakes;
  const own = useMemo(() => findMistakes(items), [items]);
  const isSample = own.length === 0;
  const all = useMemo(() => (isSample ? findMistakes(COMMON_MISTAKES) : own), [own, isSample]);

  const [learned, setLearned] = useState(readLearned);
  /** The words in the box. A new round brings the next ones. */
  const [round, setRound] = useState(0);
  // Words that are learned during a round stay in it, so that they can be seen leaving.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const words = useMemo(() => all.filter(({ id }) => !learned.has(id)).slice(0, MAX_WORDS), [all, round]);
  const [kind, setKind] = useState<ChangeKind | null>(null);
  const [activeId, setActiveId] = useState<string>();
  const pile = useRef<WordPileHandle>(null);

  const left = words.filter(({ id }) => !learned.has(id));
  const shown = left.filter((word) => !kind || word.kind === kind);
  // While the right word is on its way out, it is still the one in the sentence.
  const active = words.find(({ id }) => id === activeId) ?? shown[0];
  const leftInAll = all.filter(({ id }) => !learned.has(id)).length;

  const kinds = useMemo(() => {
    const counts = new Map<ChangeKind, number>();
    for (const word of left) counts.set(word.kind, (counts.get(word.kind) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [left]);

  const learn = (word: Mistake) => {
    // It stays in the sentence until the next word comes.
    setActiveId(word.id);
    const next = new Set(learned).add(word.id);
    setLearned(next);
    saveLearned(next);
  };

  const goOn = (from: Mistake) => {
    const rest = left.filter(({ id }) => id !== from.id);
    if (rest.length === 0) { setActiveId(undefined); setKind(null); setRound((n) => n + 1); return; }
    const sameKind = rest.filter((word) => !kind || word.kind === kind);
    if (sameKind.length === 0) setKind(null);
    const queue = sameKind.length ? sameKind : rest;
    const at = words.findIndex(({ id }) => id === from.id);
    setActiveId((queue.find((word) => words.indexOf(word) > at) ?? queue[0]).id);
  };

  const startAgain = () => {
    const next = new Set(learned);
    for (const { id } of all) next.delete(id);
    setLearned(next);
    saveLearned(next);
    setActiveId(undefined);
    setRound((n) => n + 1);
  };

  return (
    <section aria-labelledby="mistakes" className="rounded-2xl border border-border bg-card p-5 shadow-card-premium sm:p-8">
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:grid-rows-[auto_1fr]">
        <div>
          <h2 id="mistakes" className="text-2xl font-bold tracking-tight">{m.title}</h2>
          <p className="mt-2 max-w-md text-pretty text-muted-foreground">{isSample ? m.sampleIntro : m.intro}</p>
        </div>

        <div className="flex min-w-0 flex-col gap-3 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {active ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                {kinds.length > 1 && (
                  <>
                    <Chip isOn={!kind} onClick={() => { setKind(null); setActiveId(undefined); }}>{m.all}</Chip>
                    {kinds.slice(0, 4).map(([name, n]) => (
                      <Chip key={name} isOn={kind === name} onClick={() => { setKind(name); setActiveId(left.find((word) => word.kind === name)?.id); }}>
                        {t.editor.kinds[name].label} <span className="tabular-nums opacity-70">{n}</span>
                      </Chip>
                    ))}
                  </>
                )}
                <span className="ms-auto whitespace-nowrap text-muted-foreground" aria-live="polite">{count(m.left, leftInAll)}</span>
              </div>
              <div className="flex-1">
                <WordPile
                  key={`${round}-${isSample}`}
                  ref={pile}
                  words={words}
                  gone={learned}
                  activeId={active.id}
                  isShown={(word) => !kind || word.kind === kind}
                  onPick={(word) => setActiveId(word.id)}
                  label={m.title}
                />
              </div>
            </>
          ) : (
            <div className="grid min-h-[270px] flex-1 place-content-center justify-items-center rounded-xl border border-dashed border-border bg-background p-6 text-center">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-accent text-accent-foreground"><Check className="h-6 w-6" /></span>
              <p className="mt-4 text-lg font-semibold">{m.emptyTitle}</p>
              <p className="mt-1 text-muted-foreground">{m.emptyText}</p>
              <Button variant="outline" className="mt-5" onClick={startAgain}>{m.again}</Button>
            </div>
          )}
        </div>

        {active && <Task key={`${round}${active.id}`} word={active} onRight={learn} onWrong={() => pile.current?.hop(active.id)} onNext={() => goOn(active)} />}
      </div>
    </section>
  );
};

const Chip = ({ isOn, ...props }: { isOn: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button
    type="button"
    aria-pressed={isOn}
    className={cn(
      "rounded-full border px-3 py-1 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      isOn ? "border-primary bg-accent text-accent-foreground" : "border-border text-muted-foreground hover:text-foreground",
    )}
    {...props}
  />
);

interface TaskProps {
  word: Mistake;
  onRight: (word: Mistake) => void;
  onWrong: () => void;
  onNext: () => void;
}

/** The sentence with the wrong word in it, ready to be corrected. */
const Task = ({ word, onRight, onWrong, onNext }: TaskProps) => {
  const { t } = useLanguage();
  const m = t.profile.mistakes;
  const [answer, setAnswer] = useState(word.original);
  const [status, setStatus] = useState<Status>("asking");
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
      onRight(word);
    } else {
      setStatus("wrong");
      onWrong();
    }
  };

  const isOpen = status === "asking" || status === "wrong";
  return (
    <form onSubmit={check} noValidate>
      <p className="text-sm font-semibold">{m.task}</p>
      <p lang="bg" dir="ltr" className="mt-3 text-pretty lg:min-h-[5.25rem] text-xl leading-[2.1]">
        {word.before}
        {isOpen ? (
          <input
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

export default Mistakes;
