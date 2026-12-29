import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarPlus, Loader2, TriangleAlert, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { LANGUAGES } from "@/i18n/languages";
import { explainLetter, LimitError, NetworkError, SignedOutError, SlowError } from "@/lib/corrector";
import { isPicture, kindOf, openDocument, type OpenDocument } from "@/lib/document/open";
import { saveBlob } from "@/lib/files";
import { saveLetter, type SavedLetter } from "@/lib/history";
import { REQUEST_CHARS } from "@/lib/plans";
import {
  calendarFile, checkExplanation, dayOf, daysUntil, exampleLetter, googleCalendarLink, hidePersonalNumbers, isoDate,
  type CheckedStep, type Place, type StepKind,
} from "@/lib/received";
import { findScamSigns, linksIn, type Link } from "@/lib/scam";
import type { Remaining } from "@/lib/usage";
import { cn } from "@/lib/utils";

interface Props {
  /** Files that were dropped on the editor. */
  dropped: File[];
  /** A letter from the history. */
  earlier: SavedLetter | null;
  onEarlierShown: () => void;
  /** The long explanation gives way to the empty field. */
  onAnother: () => void;
  onLimit: (reason: string) => void;
  onRemaining: (remaining?: Remaining) => void;
  /** Opens the draft of the answer where it becomes Bulgarian. */
  onReply: (draft: string) => void;
}

const KINDS: StepKind[] = ["must", "may", "know"];

/** Where the words of an opened file stand in its whole text, to know which of them were hard to read. */
const unclearIn = (doc: OpenDocument) => (place: Place) => {
  if (doc.kind !== "pdf") return false;
  let from = 0;
  return doc.file.blocks.some((block, i) => {
    const [start, end] = [Math.max(place.start - from, 0), Math.min(place.end - from, block.length)];
    from += block.length + 1;
    return start < end && doc.kind === "pdf" && doc.file.isUnclear(i, start, end);
  });
};

/** A Bulgarian letter on one side, on the other what it wants from the reader, in their language. */
const LetterReader = ({ dropped, earlier, onEarlierShown, onAnother, onLimit, onRemaining, onReply }: Props) => {
  const { user } = useAuth();
  const { t, language, count } = useLanguage();
  const r = t.received;
  const [input, setInput] = useState("");
  /** Where the links of a pasted e-mail lead. */
  const [links, setLinks] = useState<Link[]>([]);
  const [result, setResult] = useState<SavedLetter | null>(null);
  const [received, setReceived] = useState("");
  const [active, setActive] = useState<number | null>(null);
  const [busy, setBusy] = useState<"reading" | "explaining" | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const opened = useRef(dropped);
  const letterPane = useRef<HTMLDivElement>(null);
  const resultPane = useRef<HTMLDivElement>(null);
  const { locale } = LANGUAGES[language];

  const show = (next: SavedLetter) => {
    setResult(next);
    setReceived("");
    setActive(null);
    if (window.innerWidth < 768) requestAnimationFrame(() => resultPane.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const explain = async (letter: string, doc?: OpenDocument, links: Link[] = []) => {
    if (!letter.trim()) return;
    if (letter.length > REQUEST_CHARS) { toast.error(r.tooLong); return; }
    setBusy("explaining");
    try {
      const { explanation, remaining } = await explainLetter(hidePersonalNumbers(letter), language);
      onRemaining(remaining);
      const next = {
        letter,
        explanation: checkExplanation(hidePersonalNumbers(letter), explanation, doc && unclearIn(doc)),
        signs: findScamSigns(letter, links),
        isScan: doc?.kind === "pdf" && doc.file.scannedPages.size > 0,
      };
      show(next);
      saveLetter({ ...next, letter: hidePersonalNumbers(letter) }, user?.id);
    } catch (error) {
      if (error instanceof LimitError) onLimit(error.reason);
      else toast.error(error instanceof SlowError ? t.errors.slow : error instanceof NetworkError ? t.errors.network : error instanceof SignedOutError ? t.errors.unauthorized : r.failed);
    } finally {
      setBusy(null);
    }
  };

  const openFiles = async (files: File[]) => {
    if (!files.length || busy) return;
    if (files.some((file) => !kindOf(file)) || (files.length > 1 && !files.every(isPicture))) { toast.error(r.fileType); return; }
    setBusy("reading");
    let doc: OpenDocument;
    try {
      doc = await openDocument(files);
      if (!doc.file.blocks.some((text) => text.trim())) throw new Error("Empty letter");
    } catch {
      toast.error(t.editor.errors.scanned);
      setBusy(null);
      return;
    }
    const letter = doc.file.blocks.join("\n");
    setInput(letter);
    await explain(letter, doc);
  };

  useEffect(() => {
    if (opened.current === dropped) return;
    opened.current = dropped;
    openFiles(dropped);
    // Only a new drop opens something.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dropped]);

  useEffect(() => {
    if (!earlier) return;
    setInput(earlier.letter);
    show(earlier);
    onEarlierShown();
    // Only a letter that was just chosen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [earlier]);

  const startAgain = () => {
    setResult(null);
    setInput("");
    setLinks([]);
    onAnother();
    requestAnimationFrame(() => document.getElementById("received")?.focus({ preventScroll: true }));
  };

  const showExample = () => {
    const { text, steps } = exampleLetter();
    const { steps: said, ...rest } = r.example;
    setInput(text);
    show({ letter: text, explanation: checkExplanation(text, { ...rest, missing: [], warnings: [], steps: steps.map((step, i) => ({ ...step, text: said[i] })) }), signs: [], isScan: false });
  };

  const showInLetter = (index: number) => {
    setActive(index);
    const pane = letterPane.current;
    const mark = pane?.querySelector<HTMLElement>(`[data-step="${index}"]`);
    if (pane && mark) pane.scrollTo({ top: mark.offsetTop - pane.clientHeight / 3, behavior: "smooth" });
  };

  if (!result) {
    return (
      <div className="flex flex-col">
        <div className="px-4 pt-5 sm:px-6">
          <label htmlFor="received" className="text-xl font-semibold">{r.title}</label>
          <p className="mt-1 max-w-2xl text-pretty text-muted-foreground">{r.intro}</p>
        </div>
        <textarea
          id="received"
          lang="bg"
          dir="auto"
          spellCheck={false}
          value={input}
          readOnly={!!busy}
          placeholder={r.placeholder}
          onChange={(ev) => { setInput(ev.target.value); if (!ev.target.value.trim()) setLinks([]); }}
          onPaste={(ev) => { const found = linksIn(ev.clipboardData.getData("text/html")); setLinks((known) => (input.trim() ? [...known, ...found] : found)); }}
          className="mt-4 h-[clamp(132px,22vh,240px)] w-full resize-none bg-transparent px-4 text-base leading-7 placeholder:text-muted-foreground/70 focus:outline-none sm:px-6"
        />
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="lg" className="px-4" disabled={!!busy} onClick={() => fileInput.current?.click()}>
              {busy === "reading" ? <Loader2 className="animate-spin" /> : <Upload />} {busy === "reading" ? t.editor.reading : r.choose}
            </Button>
            {!input && <Button variant="ghost" size="lg" className="px-3 text-primary" onClick={showExample}>{t.editor.tryExample}</Button>}
          </div>
          <Button variant="emerald" size="lg" className="px-6 text-[15px] max-sm:w-full" disabled={!!busy || !input.trim()} onClick={() => explain(input, undefined, links)}>
            {busy === "explaining" && <Loader2 className="animate-spin" />} {busy === "explaining" ? r.explaining : r.explain}
          </Button>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept=".docx,.pdf,image/*,application/pdf"
            aria-label={r.choose}
            className="hidden"
            onChange={(ev) => { openFiles(Array.from(ev.target.files ?? [])); ev.target.value = ""; }}
          />
        </div>
        <p className="border-t border-border px-4 py-3 text-pretty text-sm text-muted-foreground sm:px-6">{r.private}</p>
      </div>
    );
  }

  const { letter, explanation, isScan, signs } = result;
  const { warnings } = explanation;
  const isSuspicious = signs.length + warnings.length > 0;
  const { steps, reply } = explanation;
  const asDate = (day: string) => new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
  const left = (day: string) => {
    const days = daysUntil(day);
    return days < 0 ? r.passed : days === 0 ? r.today : count(r.daysLeft, days);
  };

  const stepRow = (step: CheckedStep, index: number) => {
    const day = dayOf(step, received);
    return (
      <li key={index} className={cn("rounded-lg px-3 py-3 transition-colors", active === index && "bg-accent/60")}>
        <button type="button" onClick={() => showInLetter(index)} className="block w-full rounded text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="block text-pretty text-[1.0625rem] font-medium leading-relaxed">{step.text}</span>
          {step.place && <span lang="bg" dir="ltr" className="mt-1 block text-pretty text-sm leading-relaxed text-muted-foreground">{letter.slice(step.place.start, step.place.end).replace(/\s+/g, " ")}</span>}
        </button>
        {isSuspicious ? null : day ? (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <p><time dateTime={day} className="font-semibold">{asDate(day)}</time> <span className={cn("text-sm", daysUntil(day) < 4 ? "font-semibold text-destructive" : "text-muted-foreground")}>{left(day)}</span></p>
            {daysUntil(day) >= 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="sm" className="text-primary"><CalendarPlus /> {r.calendar}</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem asChild className="cursor-pointer">
                    <a href={googleCalendarLink(day, step.text, step.quote)} target="_blank" rel="noopener noreferrer">{r.googleCalendar}</a>
                  </DropdownMenuItem>
                  <DropdownMenuItem className="cursor-pointer" onClick={() => saveBlob(new Blob([calendarFile(day, step.text, step.quote)], { type: "text/calendar;charset=utf-8" }), "GrammaBG.ics")}>
                    {r.otherCalendar}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        ) : null}
        {!isSuspicious && !step.date && step.daysFromReceipt && (
          <label className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            {r.receivedOn}
            <input type="date" max={isoDate(new Date())} value={received} onChange={(ev) => setReceived(ev.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:[color-scheme:dark]" />
          </label>
        )}
        {!step.sure && <Caution>{step.place ? r.unsure : r.notFound}</Caution>}
      </li>
    );
  };

  return (
    <div className="grid md:grid-cols-2">
      <div ref={resultPane} className="min-w-0 scroll-mt-20 px-4 py-5 sm:px-6 md:order-2 md:border-s md:border-border">
        {isSuspicious && (
          <section role="alert" className="mb-6 rounded-xl border-2 border-destructive bg-destructive/5 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-xl font-bold tracking-tight text-destructive"><TriangleAlert className="h-5 w-5 shrink-0" aria-hidden="true" /> {r.scam.title}</h2>
            <p className="mt-2 text-pretty font-medium leading-relaxed">{r.scam.advice}</p>
            <ul className="mt-3 list-disc space-y-2 ps-5 text-pretty leading-relaxed marker:text-destructive">
              {signs.map((sign) => <li key={JSON.stringify(sign)} className="break-words">{Object.entries(sign).reduce((text, [key, value]) => text.replace(`{${key}}`, () => `\u2068${value}\u2069`), r.scam.signs[sign.kind])}</li>)}
              {warnings.map(({ text, quote }) => (
                <li key={text}>{text}<span lang="bg" dir="ltr" className="mt-0.5 block text-sm text-muted-foreground">{quote}</span></li>
              ))}
            </ul>
          </section>
        )}
        {explanation.from && !isSuspicious && <p className="text-sm font-semibold text-primary">{r.from.replace("{name}", explanation.from.text)}</p>}
        <p className="mt-1 text-pretty text-lg leading-relaxed">{explanation.about}</p>
        {!explanation.aboutIsSure && <Caution>{r.unsure}</Caution>}
        {KINDS.map((kind) => {
          const own = steps.map((step, i) => ({ step, i })).filter(({ step }) => step.kind === kind);
          return own.length > 0 && (
            <section key={kind} className="mt-6">
              <h2 className="text-lg font-bold tracking-tight">{isSuspicious && kind === "must" ? r.scam.wants : r[kind]}</h2>
              <ul className="-mx-3 mt-1">{own.map(({ step, i }) => stepRow(step, i))}</ul>
            </section>
          );
        })}
        {explanation.missing.length > 0 && (
          <section className="mt-6">
            <h2 className="text-lg font-bold tracking-tight">{r.missing}</h2>
            <ul className="mt-2 space-y-1.5 text-pretty leading-relaxed text-muted-foreground">{explanation.missing.map((item) => <li key={item}>{item}</li>)}</ul>
          </section>
        )}
        <div className="mt-7 flex flex-wrap items-center gap-2">
          {reply && !isSuspicious && <Button variant="emerald" size="lg" className="px-5" onClick={() => onReply(reply)}>{r.reply}</Button>}
          <Button variant="outline" size="lg" className="px-4" onClick={startAgain}>{r.another}</Button>
        </div>
        <p className="mt-4 text-pretty text-sm leading-relaxed text-muted-foreground">{isScan && `${r.scan} `}{!isSuspicious && `${r.scam.none} `}{r.note}</p>
      </div>

      <div className="min-w-0 border-t border-border bg-secondary/30 md:order-1 md:border-t-0">
        <div className="md:sticky md:top-20">
          <h2 className="px-4 pt-5 text-sm font-semibold sm:px-6">{r.letter}</h2>
          <div ref={letterPane} className="relative max-h-[70vh] overflow-y-auto px-4 py-4 sm:px-6">
            <LetterText letter={letter} steps={steps} active={active} onSelect={setActive} />
          </div>
        </div>
      </div>
    </div>
  );
};

const Caution = ({ children }: { children: string }) => (
  <p className="mt-2 rounded-md bg-amber-100 px-3 py-2 text-pretty text-sm text-amber-950 dark:bg-amber-500/15 dark:text-amber-100">{children}</p>
);

/** The letter, with the sentences marked that the explanation rests on. */
const LetterText = ({ letter, steps, active, onSelect }: { letter: string; steps: CheckedStep[]; active: number | null; onSelect: (index: number) => void }) => {
  const parts = useMemo(() => {
    const out: { text: string; step?: number }[] = [];
    let from = 0;
    const places = steps.flatMap(({ place }, step) => (place ? [{ ...place, step }] : [])).sort((a, b) => a.start - b.start);
    for (const { start, end, step } of places) {
      // Two statements from the same sentence share its mark.
      if (start < from) continue;
      out.push({ text: letter.slice(from, start) }, { text: letter.slice(start, end), step });
      from = end;
    }
    return [...out, { text: letter.slice(from) }];
  }, [letter, steps]);

  const isActive = (step: number) => {
    if (active === null) return false;
    const [own, chosen] = [steps[step].place, steps[active].place];
    return step === active || (!!own && !!chosen && own.start < chosen.end && chosen.start < own.end);
  };

  return (
    <p lang="bg" dir="ltr" className="whitespace-pre-wrap break-words text-base leading-7">
      {parts.map(({ text, step }, i) => step === undefined ? text : (
        <mark key={i} data-step={step} onClick={() => onSelect(step)} className={cn("letter-mark", isActive(step) && "letter-mark-active")}>{text}</mark>
      ))}
    </p>
  );
};

export default LetterReader;
