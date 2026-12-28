import { useEffect, useRef } from "react";
import { Slider } from "@/components/ui/slider";
import { useLanguage } from "@/i18n/LanguageContext";
import { FREE_PAGES, PRO_PAGES } from "@/lib/plans";
import { createPaperStack, type PaperStack } from "./paperStack";

/** The visitor says how long the file is, the pile grows, and the page says which plan is enough. */
const PlanFinder = ({ pages, onChange }: { pages: number; onChange: (pages: number) => void }) => {
  const { t, count } = useLanguage();
  const { question, free, pro } = t.pricing.finder;
  const canvas = useRef<HTMLCanvasElement>(null);
  const stack = useRef<PaperStack>();

  useEffect(() => {
    stack.current = createPaperStack(canvas.current!, FREE_PAGES);
    return () => stack.current?.dispose();
  }, []);
  useEffect(() => stack.current?.setPages(pages), [pages]);

  return (
    <div className="w-full max-w-[352px] max-md:mx-auto">
      <canvas ref={canvas} aria-hidden="true" className="h-[250px] w-full" />
      <div className="mt-3 flex items-baseline justify-between gap-4">
        <p id="plan-finder" className="font-medium">{question}</p>
        <p className="whitespace-nowrap text-lg font-semibold tabular-nums">{count(t.doc.pages, pages)}</p>
      </div>
      <Slider
        className="mt-4"
        min={1}
        max={PRO_PAGES}
        value={[pages]}
        onValueChange={([value]) => onChange(value)}
        aria-labelledby="plan-finder"
      />
      <p aria-live="polite" className="mt-4 min-h-12 text-pretty font-semibold text-primary">{pages <= FREE_PAGES ? free : pro}</p>
    </div>
  );
};

export default PlanFinder;
