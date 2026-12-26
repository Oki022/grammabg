import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import FindingsList from "@/components/document/FindingsList";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { correctBlocks, LimitError, NetworkError, SignedOutError } from "@/lib/corrector";
import { findDocumentChanges, type DocumentChange } from "@/lib/document/changes";
import { checkDocument } from "@/lib/document/checks";
import { countPages } from "@/lib/document/open";
import { isKept, readKeptWords } from "@/lib/keptWords";
import { FREE_PAGES, PRO_PAGES, REQUEST_CHARS } from "@/lib/plans";
import { useChecks } from "@/lib/usage";
import { cn } from "@/lib/utils";
import { forget, openInBrowser, readText, showPlace, writeChanges, type OpenedText } from "./office";
import { paragraphNow } from "./places";
import SignIn from "./SignIn";

const SITE = "https://grammabg.com";

type State = "written" | "refused" | "lost";

/** Checks the open document and writes the chosen corrections into it. */
const WordPane = () => {
  const { user, isPro, signOut } = useAuth();
  const { t, language, setLanguage } = useLanguage();
  const { checks, update } = useChecks();
  const w = t.word;
  const d = t.doc;

  const [opened, setOpened] = useState<OpenedText | null>(null);
  const [changes, setChanges] = useState<DocumentChange[]>([]);
  const [states, setStates] = useState<ReadonlyMap<number, State>>(new Map());
  const [progress, setProgress] = useState<number | null>(null);
  const [isWriting, setIsWriting] = useState(false);
  const [tracked, setTracked] = useState(true);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [limit, setLimit] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const report = useMemo(() => opened && checkDocument(opened.blocks, opened.tables), [opened]);
  const pending = changes.filter((change) => !states.has(change.id));
  const count = (state: State) => [...states.values()].filter((own) => own === state).length;
  const isChecking = progress !== null;
  const pages = isPro ? PRO_PAGES : FREE_PAGES;

  useEffect(() => { if (opened) heading.current?.focus(); }, [opened]);

  const messageOf = (error: unknown) =>
    error instanceof NetworkError ? t.errors.network : error instanceof SignedOutError ? t.errors.unauthorized : t.errors.generic;

  const check = async (onlySelected: boolean) => {
    if (isChecking) return;
    setProgress(0.04);
    setNotes([]);
    setLimit(null);
    if (opened) forget(opened.paragraphs);
    setOpened(null);
    let read: OpenedText | undefined;
    try {
      read = await readText(onlySelected);
      if (!read.blocks.some((text) => /\p{L}{2}/u.test(text))) {
        setNotes([onlySelected ? w.nothingSelected : w.empty]);
        forget(read.paragraphs);
        return;
      }
      const answer = await correctBlocks(read.blocks, {
        maxChars: REQUEST_CHARS * (pages / FREE_PAGES),
        onProgress: (share) => setProgress(Math.max(0.04, share)),
      });
      const diff = findDocumentChanges(read.blocks, answer.corrected);
      const kept = readKeptWords();
      setChanges(diff.changes.filter((change) => !isKept(kept, change.original)));
      setStates(new Map());
      setActiveId(null);
      setOpened(read);
      update(answer.remaining);
      if (answer.failure instanceof LimitError) setLimit(answer.failure.reason);
      setNotes([
        ...(countPages(read.blocks) > pages ? [d.onlyFirst.replace("{n}", String(pages))] : []),
        ...(answer.complete ? [] : [d.incomplete]),
        ...(diff.skipped ? [d.skipped.replace("{n}", String(diff.skipped))] : []),
      ]);
    } catch (error) {
      if (read) forget(read.paragraphs);
      if (error instanceof LimitError) setLimit(error.reason);
      else setNotes([messageOf(error)]);
    } finally {
      setProgress(null);
    }
  };

  /** A paragraph as it stands in Word now, after the corrections that were already written. */
  const current = (block: number) =>
    paragraphNow(opened!.blocks[block], changes.filter((change) => change.block === block && states.get(change.id) === "written"));

  const write = async (chosen: DocumentChange[]) => {
    setIsWriting(true);
    setNotes([]);
    try {
      const written = await writeChanges(chosen.map((change) => {
        const { text, move } = current(change.block);
        return { change: { ...change, start: move(change.start), end: move(change.end) }, paragraph: opened!.paragraphs[change.block], text };
      }), tracked);
      setStates((before) => new Map([...before, ...chosen.map((change): [number, State] => [change.id, written.includes(change.id) ? "written" : "lost"])]));
      if (written.length < chosen.length) setNotes([w.lost.replace("{n}", String(chosen.length - written.length))]);
    } catch {
      setNotes([w.readOnly]);
    } finally {
      setIsWriting(false);
    }
  };

  const show = (block: number, start: number, end: number) => {
    const { text, move } = current(block);
    showPlace(opened!.paragraphs[block], text, move(start), move(end)).catch(() => setNotes([w.moved]));
  };

  const dialogs = t.editor.dialogs;
  const limitText = limit && (dialogs[limit as "daily" | "long" | "monthly"] ?? dialogs.daily);

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      <header className="flex items-center gap-2 border-b border-border px-3 py-2">
        <img src="/word/icon-32.png" alt="" width={24} height={24} />
        <span className="font-display text-base font-bold">Gramma<span className="text-primary">BG</span></span>
        <button
          type="button"
          onClick={() => setLanguage(language === "bg" ? "en" : "bg")}
          aria-label={language === "bg" ? "English" : "Български"}
          className="ml-auto h-8 rounded-md px-2 text-xs font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {language === "bg" ? "EN" : "BG"}
        </button>
        <Button variant="ghost" size="sm" className="px-2" onClick={() => (user ? signOut() : setIsSigningIn(!isSigningIn))}>
          {user ? w.signOut : t.nav.login}
        </Button>
      </header>

      <main className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        {isSigningIn && !user && <SignIn onClose={() => setIsSigningIn(false)} />}

        {!opened && (
          <section>
            <h1 className="text-lg font-semibold">{isChecking ? t.editor.fixing : w.title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{w.intro}</p>
            {isChecking && (
              <div role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={t.editor.fixing} className="mt-4 h-2 overflow-hidden rounded-full bg-foreground/10">
                <div className="h-full animate-pulse rounded-full bg-primary transition-[width] duration-700" style={{ width: `${progress * 100}%` }} />
              </div>
            )}
          </section>
        )}

        {limitText && (
          <section role="alert" className="rounded-xl border border-border bg-card p-3">
            <h2 className="font-semibold">{limitText.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{limitText.desc}</p>
            {!isPro && <Button variant="emerald" size="sm" className="mt-3 w-full" onClick={() => openInBrowser(`${SITE}/pricing`)}>{dialogs.seePro}</Button>}
          </section>
        )}
        {notes.map((note) => <p key={note} role="status" className="rounded-lg bg-secondary px-3 py-2 text-sm">{note}</p>)}

        {opened && report && (
          <>
            <section aria-live="polite">
              <h1 ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
                {changes.length === 0 ? t.editor.noFixes : pending.length ? `${pending.length} ${pending.length === 1 ? t.editor.fixOne : t.editor.fixMany}` : w.ready}
              </h1>
              {count("written") > 0 && <p className="mt-1 text-sm text-muted-foreground">{w.written.replace("{n}", String(count("written")))} {tracked ? w.undoTracked : w.undo}</p>}
            </section>
            <FindingsList findings={report.findings} onShow={(index) => { const { block, start, end } = report.findings[index]; show(block, start, end); }} />
            {pending.length > 0 && (
              <ul className="-mx-1" lang="bg">
                {pending.map((change) => (
                  <li key={change.id} data-testid="change" className={cn("flex items-center rounded-lg hover:bg-secondary/70", activeId === change.id && "bg-secondary")}>
                    <button
                      type="button"
                      onClick={() => { setActiveId(change.id); show(change.block, change.start, change.end); }}
                      className="min-w-0 flex-1 rounded-lg px-2 py-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="block break-words">
                        {change.original && <span className="text-destructive line-through decoration-destructive/60 dark:text-[#ff8f86]">{change.original}</span>}
                        <span className="font-semibold text-primary"> {change.corrected}</span>
                      </span>
                      <span className="block text-xs text-muted-foreground">{activeId === change.id ? t.editor.kinds[change.kind].rule : t.editor.kinds[change.kind].label}</span>
                    </button>
                    {([["written", w.accept, Check, () => write([change])], ["refused", w.refuse, X, () => setStates((before) => new Map(before).set(change.id, "refused"))]] as const).map(([state, label, Icon, act]) => (
                      <button
                        key={state}
                        type="button"
                        disabled={isWriting}
                        onClick={act}
                        aria-label={`${label}: ${change.original || change.corrected}`}
                        title={label}
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                      >
                        <Icon className={cn("h-4 w-4", state === "written" && "text-primary")} />
                      </button>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>

      <footer className="space-y-2 border-t border-border bg-card p-3">
        {opened && pending.length > 0 && (
          <>
            <Button variant="emerald" size="lg" className="w-full" disabled={isWriting} onClick={() => write(pending)}>
              {isWriting && <Loader2 className="animate-spin" />} {w.acceptAll}
            </Button>
            <label className="flex cursor-pointer items-center gap-2 py-1 text-sm">
              <input type="checkbox" checked={tracked} onChange={(event) => setTracked(event.target.checked)} className="h-4 w-4 accent-[hsl(var(--primary))]" />
              {w.track}
            </label>
          </>
        )}
        <Button variant={opened ? "outline" : "emerald"} size="lg" className="w-full" disabled={isChecking || isWriting} onClick={() => check(false)}>
          {isChecking && <Loader2 className="animate-spin" />} {isChecking ? `${Math.round(progress * 100)}%` : opened ? w.again : w.check}
        </Button>
        {!opened && <Button variant="outline" size="lg" className="w-full" disabled={isChecking} onClick={() => check(true)}>{w.checkSelected}</Button>}
        <p className="text-xs text-muted-foreground">
          {!isPro && `${checks === 0 ? t.editor.checksNone : checks === 1 ? t.editor.checksLeftOne : t.editor.checksLeft.replace("{n}", String(checks))} `}{w.private}
        </p>
      </footer>
    </div>
  );
};

export default WordPane;
