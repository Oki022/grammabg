import { useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";
import type { HistoryItem } from "@/lib/history";
import { COMMON_MISTAKES, findMistakes, readLearned, saveLearned, type Mistake } from "@/lib/mistakes";
import MistakeTask from "./MistakeTask";
import WordPile, { type WordPileHandle } from "./WordPile";

/** Few enough that every word can be read. The next ones come with the next round. */
const MAX_WORDS = window.matchMedia("(min-width: 1024px)").matches ? 10 : 7;

/** The pile of the user's own mistakes. A word that they type correctly leaves it. */
const Mistakes = ({ items }: { items: HistoryItem[] }) => {
  const { t, count } = useLanguage();
  const m = t.profile.mistakes;
  const own = useMemo(() => findMistakes(items.filter(({ kind }) => kind !== "letter")), [items]);
  const isSample = own.length === 0;
  const all = useMemo(() => (isSample ? findMistakes(COMMON_MISTAKES) : own), [own, isSample]);

  const [learned, setLearned] = useState(readLearned);
  /** The words in the box. A new round brings the next ones. */
  const [round, setRound] = useState(0);
  // Words that are learned during a round stay in it, so that they can be seen leaving.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const words = useMemo(() => all.filter(({ id }) => !learned.has(id)).slice(0, MAX_WORDS), [all, round]);
  const [activeId, setActiveId] = useState<string>();
  const pile = useRef<WordPileHandle>(null);

  const left = words.filter(({ id }) => !learned.has(id));
  // While the right word is on its way out, it is still the one in the sentence.
  const active = words.find(({ id }) => id === activeId) ?? left[0];
  const leftInAll = all.filter(({ id }) => !learned.has(id)).length;

  const learn = (word: Mistake) => {
    // It stays in the sentence until the next word comes.
    setActiveId(word.id);
    const next = new Set(learned).add(word.id);
    setLearned(next);
    saveLearned(next);
  };

  const goOn = (from: Mistake) => {
    const rest = left.filter(({ id }) => id !== from.id);
    if (rest.length === 0) { setActiveId(undefined); setRound((n) => n + 1); return; }
    const at = words.findIndex(({ id }) => id === from.id);
    setActiveId((rest.find((word) => words.indexOf(word) > at) ?? rest[0]).id);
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
              <div className="flex-1">
                <WordPile
                  key={`${round}-${isSample}`}
                  ref={pile}
                  words={words}
                  gone={learned}
                  activeId={active.id}
                  onPick={(word) => setActiveId(word.id)}
                  label={m.title}
                />
              </div>
              <p className="text-end text-sm text-muted-foreground" aria-live="polite">{count(m.left, leftInAll)}</p>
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

        {active && <MistakeTask key={`${round}${active.id}`} word={active} onRight={learn} onWrong={() => pile.current?.hop(active.id)} onNext={() => goOn(active)} />}
      </div>
    </section>
  );
};

export default Mistakes;
