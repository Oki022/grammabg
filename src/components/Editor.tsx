import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Check, ClipboardPaste, Copy, Download, FileText, History, Loader2, MailOpen, Type, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import HistoryDrawer from "@/components/HistoryDrawer";
import DropZone from "@/components/document/DropZone";
import FindingsList from "@/components/document/FindingsList";
import CorrectedText from "@/components/editor/CorrectedText";
import LimitDialog, { type LimitKind } from "@/components/editor/LimitDialog";
import ReadBackRow, { type ReadBack } from "@/components/editor/ReadBackRow";
import SourceField from "@/components/editor/SourceField";
import { useAuth } from "@/hooks/useAuth";
import { readerLanguage } from "@/i18n/languages";
import { useLanguage } from "@/i18n/LanguageContext";
import { visitAction } from "@/lib/visit";
import { correctBlocks, correctText, LimitError, NetworkError, SignedOutError, SlowError } from "@/lib/corrector";
import { touchesData } from "@/lib/document/changes";
import { checkDocument } from "@/lib/document/checks";
import { isPicture, kindOf, openDocument, type OpenDocument } from "@/lib/document/open";
import { savePdf, saveTxt } from "@/lib/files";
import { saveToHistory, type HistoryItem, type SavedLetter } from "@/lib/history";
import { isKept, keepWord, readKeptWords } from "@/lib/keptWords";
import { PRO_FILES_AT_ONCE, REQUEST_CHARS } from "@/lib/plans";
import { readDraft, saveDraft } from "@/lib/draft";
import { composeText, diffTexts, type Change } from "@/lib/textDiff";
import { useChecks } from "@/lib/usage";
import { cn } from "@/lib/utils";

const DocumentWorkspace = lazy(() => import("@/components/document/DocumentWorkspace"));
const BatchWorkspace = lazy(() => import("@/components/document/BatchWorkspace"));

const LetterReader = lazy(() => import("@/components/received/LetterReader"));

const MODE_KEY = "grammabg-mode";

type Mode = "text" | "document" | "letter";

interface Result {
  /** The text that was sent. The marks on the left are shown only while it is unchanged. */
  source: string;
  output: string;
  isExample?: boolean;
}

interface Opened {
  /** A new number for every opened file, so that nothing of the previous one stays on the screen. */
  id: number;
  document: OpenDocument;
  name: string;
  sample?: string[];
  /** The corrected paragraphs of a document from the history. */
  earlier?: string[];
}

/** A text that another app shared comes first. */
const readFirstText = () => new URLSearchParams(window.location.search).get("text") ?? readDraft();

/** Back to the top of the editor, when what stands in it becomes shorter or changes. */
const scrollToEditor = () => requestAnimationFrame(() => document.getElementById("editor")?.scrollIntoView({ block: "start" }));

const countWords = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0);

/** Numbers and links come back as the user wrote them, whatever the corrector answered. */
const protectData = (source: string, output: string) => {
  const { changes, corrected, rewritten } = diffTexts(source, output);
  const unsafe = changes.filter(touchesData);
  return rewritten || !unsafe.length ? output : composeText(corrected, new Set(unsafe.map((change) => change.id)));
};

const Editor = () => {
  const { user, isPro } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { t, language, count } = useLanguage();
  const e = t.editor;
  const { checks, update: updateChecks, usedUp } = useChecks();

  const [input, setInput] = useState(readFirstText);
  // Whoever chose a tab finds it again. The others start with what most people come for in their language.
  const [chosenMode, setMode] = useState(() => (input ? "text" : localStorage.getItem(MODE_KEY)) as Mode | null);
  const mode = chosenMode ?? (language === "bg" ? "document" : "text");
  /** The letter stays open while the visitor looks at another tab. */
  const [letterSeen, setLetterSeen] = useState(false);
  const [dropped, setDropped] = useState<File[]>([]);
  const [earlierLetter, setEarlierLetter] = useState<SavedLetter | null>(null);
  useEffect(() => { if (mode === "letter") setLetterSeen(true); }, [mode]);
  const [ownResult, setResult] = useState<Result | null>(null);
  const result = useMemo<Result>(() => ownResult ?? { ...t.example, isExample: true }, [ownResult, t]);
  const [reverted, setReverted] = useState<ReadonlySet<number>>(new Set());
  const [ownReadBack, setReadBack] = useState<ReadBack | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  /** Counts the results, so that the marks appear again for every new one. */
  const [run, setRun] = useState(0);
  const [fixing, setFixing] = useState(false);
  const [copied, setCopied] = useState(false);

  const [opened, setOpened] = useState<Opened | null>(null);
  const openedCount = useRef(0);
  const [batch, setBatch] = useState<File[] | null>(null);
  const [opening, setOpening] = useState(false);
  /** Which page of a scan is being read. */
  const [reading, setReading] = useState<{ page: number; total: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const [limit, setLimit] = useState<LimitKind | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const fileInput = useRef<HTMLInputElement>(null);
  const sourceField = useRef<HTMLTextAreaElement>(null);
  const resultPane = useRef<HTMLDivElement>(null);
  const shown = useRef<Result | null>(null);

  const diff = useMemo(() => diffTexts(result.source, result.output), [result.source, result.output]);
  const finalText = useMemo(() => composeText(diff.corrected, reverted), [diff, reverted]);
  const findings = useMemo(() => checkDocument(input.split("\n")).findings, [input]);

  const isUnchanged = input === result.source;
  const hasInput = !!input.trim();
  const isDone = hasInput && isUnchanged;
  /** The second half appears when it has something to show: a result, or the example the visitor asked for. */
  const hasResult = fixing || !result.isExample || isDone;
  const readBack = ((): ReadBack | null => {
    if (fixing) return language === "bg" ? null : { language };
    return result.isExample && t.example.readBack ? { language, text: t.example.readBack } : ownReadBack;
  })();

  useEffect(() => { saveDraft(input); }, [input]);
  useEffect(() => { if (chosenMode) localStorage.setItem(MODE_KEY, chosenMode); }, [chosenMode]);

  // Text or a file can be pasted anywhere on the page while nothing is open.
  useEffect(() => {
    if (mode !== "document" || opened || batch) return;
    const onPaste = (event: ClipboardEvent) => {
      if ((event.target as Element).closest?.("input, textarea")) return;
      if (event.clipboardData?.files.length) { openFiles(event.clipboardData.files); return; }
      const text = event.clipboardData?.getData("text/plain");
      if (!text?.trim()) return;
      setMode("text");
      setInput(text.replace(/\r\n/g, "\n"));
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  });

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("text")) {
      window.history.replaceState({}, "", window.location.pathname + window.location.hash);
    }
    // The profile sends an earlier text here.
    const earlier = (location.state as { earlier?: HistoryItem } | null)?.earlier;
    if (earlier) {
      openEarlier(earlier);
      navigate(location.pathname, { replace: true, state: null });
    }
    // The sections further down open the sample from here.
    const openFromPage = () => openSample();
    window.addEventListener("grammabg:sample", openFromPage);
    return () => window.removeEventListener("grammabg:sample", openFromPage);
    // Runs once: it only reads the address the page was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Without a result the example of the language is shown. */
  const show = (next: Result | null) => {
    const kept = readKeptWords();
    const { changes } = next ? diffTexts(next.source, next.output) : { changes: [] };
    setReverted(new Set(changes.filter((change) => isKept(kept, change.original)).map((change) => change.id)));
    setActiveId(null);
    setReadBack(null);
    shown.current = next;
    setResult(next);
    setRun((n) => n + 1);
  };

  /** Everything from the history opens where it was made. */
  const openEarlier = async ({ kind, title, original, corrected, letter }: HistoryItem) => {
    scrollToEditor();
    if (letter) {
      setMode("letter");
      setEarlierLetter(letter);
      return;
    }
    const [before, after] = [original.split("\n"), corrected.split("\n")];
    if (kind === "document" && before.length === after.length) {
      setMode("document");
      setOpening(true);
      try {
        const { createDocx } = await import("@/lib/document/docx");
        const document = await openDocument(new File([(await createDocx(before)) as BlobPart], "history.docx"));
        setBatch(null);
        setOpened({ id: ++openedCount.current, document, name: title ?? "GrammaBG.docx", earlier: after });
      } catch {
        toast.error(t.errors.generic);
      } finally {
        setOpening(false);
      }
      return;
    }
    setMode("text");
    setInput(original);
    show({ source: original, output: corrected });
  };

  const editInput = (text: string) => {
    setInput(text);
    if (!text && result.isExample) show(null);
  };

  const clear = () => {
    setInput("");
    show(null);
    sourceField.current?.focus();
  };

  const writeReply = (draft: string) => {
    setMode("text");
    setInput(draft);
    show(null);
    scrollToEditor();
    requestAnimationFrame(() => sourceField.current?.focus({ preventScroll: true }));
  };

  const tryExample = () => {
    setInput(t.example.source);
    show(null);
  };

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setInput(text);
    } catch {
      toast.error(e.errors.paste);
    }
    sourceField.current?.focus();
  };

  const openFiles = async (list: FileList | null | undefined) => {
    const files = Array.from(list ?? []);
    if (!files.length || opening) return;
    if (files.length === 1 && /\.txt$/i.test(files[0].name)) {
      setMode("text");
      setInput((await files[0].text()).replace(/\r\n/g, "\n"));
      return;
    }
    if (files.some((file) => !kindOf(file))) { toast.error(e.errors.type); return; }
    // Several photos are the pages of one document.
    const arePhotos = files.every(isPicture);
    if (files.length > 1 && !arePhotos) {
      if (!isPro) { setLimit("batch"); return; }
      if (files.length > PRO_FILES_AT_ONCE) { toast.error(t.doc.batchMax.replace("{n}", String(PRO_FILES_AT_ONCE))); return; }
      setMode("document");
      setOpened(null);
      setBatch(files);
      return;
    }

    const [file] = files;
    setMode("document");
    setOpening(true);
    try {
      const document = await openDocument(arePhotos ? files : file, (page, total) => setReading({ page, total }));
      if (!document.file.blocks.some((text) => text.trim())) throw new Error("Empty document");
      setBatch(null);
      setOpened({ id: ++openedCount.current, document, name: file.name });
    } catch (error) {
      const { UnreadableError } = await import("@/lib/document/pdf");
      toast.error(error instanceof UnreadableError ? e.errors.scanned : arePhotos ? e.errors.picture : e.errors[kindOf(file)!]);
    } finally {
      setOpening(false);
      setReading(null);
    }
  };

  const openSample = async () => {
    setMode("document");
    setOpening(true);
    document.getElementById("editor")?.scrollIntoView({ behavior: "smooth" });
    try {
      const [{ default: sample }, response] = await Promise.all([import("@/assets/sample/corrected.json"), fetch("/primer.docx")]);
      const name = `${t.doc.sampleName}.docx`;
      setBatch(null);
      const document = await openDocument(new File([await response.arrayBuffer()], name));
      setOpened({ id: ++openedCount.current, document, name, sample });
    } catch {
      toast.error(t.errors.network);
    } finally {
      setOpening(false);
    }
  };

  const showLimit = (reason: string) => {
    if (reason === "busy") { toast.error(t.errors.busy, { duration: 8000 }); return; }
    if (reason === "long" || reason === "batch" || reason === "monthly") setLimit(reason);
    else {
      setLimit("daily");
      usedUp();
    }
  };

  const fix = async () => {
    if (fixing) return;
    if (!hasInput) { sourceField.current?.focus(); return; }
    if (input.length > REQUEST_CHARS && !isPro) { setLimit("long"); return; }

    setFixing(true);
    try {
      let output: string;
      let coming: Promise<string | null> | undefined;
      const reader = readerLanguage(input, language);
      if (input.length > REQUEST_CHARS) {
        const lines = input.split("\n");
        const { corrected, complete, failure } = await correctBlocks(lines);
        output = lines.map((line, i) => corrected[i] ?? line).join("\n");
        if (failure instanceof LimitError) showLimit(failure.reason);
        if (!complete) toast.warning(t.doc.incomplete);
      } else {
        const answer = await correctText(input, reader);
        output = answer.text;
        coming = answer.readBack;
        updateChecks(answer.remaining);
      }
      output = protectData(input, output);
      const next = { source: input, output };
      show(next);
      if (coming && reader) {
        setReadBack({ language: reader });
        // It is dropped when another text has taken the place of this one in the meantime.
        coming.then((text) => { if (shown.current === next) setReadBack({ language: reader, text }); });
      }
      saveToHistory({ kind: "text", original: input, corrected: output }, user?.id);
      if (window.innerWidth < 768) resultPane.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      if (error instanceof LimitError) showLimit(error.reason);
      else toast.error(error instanceof SlowError ? t.errors.slow : error instanceof NetworkError ? t.errors.network : error instanceof SignedOutError ? t.errors.unauthorized : t.errors.generic);
    } finally {
      setFixing(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(finalText);
      visitAction("copy");
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(e.errors.copy);
    }
  };

  const download = async (kind: "docx" | "pdf" | "txt") => {
    try {
      if (kind === "txt") saveTxt(finalText, "GrammaBG.txt");
      else if (kind === "pdf") await savePdf(finalText, "GrammaBG.pdf");
      else {
        const [{ createDocx, DOCX_MIME }, { saveBlob }] = await Promise.all([import("@/lib/document/docx"), import("@/lib/files")]);
        saveBlob(new Blob([(await createDocx(finalText.split("\n"))) as BlobPart], { type: DOCX_MIME }), "GrammaBG.docx");
      }
    } catch {
      toast.error(e.errors.download);
    }
  };

  const toggleChange = (id: number) =>
    setReverted((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const keepChange = (change: Change) => {
    const kept = keepWord(change.original);
    setReverted((current) => new Set([...current, ...diff.changes.filter((other) => isKept(kept, other.original)).map((other) => other.id)]));
    toast.success(e.wordKept.replace("{word}", change.original));
  };

  const applied = diff.changes.length - reverted.size;
  const words = countWords(input);

  return (
    <section id="editor" aria-label={t.nav.editor} className="page-width scroll-mt-20 lg:scroll-mt-24 pb-20 md:pb-24">
      <div
        className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-card-premium [overflow:clip]"
        onDragOver={(ev) => { if (ev.dataTransfer.types.includes("Files")) { ev.preventDefault(); setDragging(true); } }}
        onDragLeave={(ev) => { if (!ev.currentTarget.contains(ev.relatedTarget as Node)) setDragging(false); }}
        onDrop={(ev) => { if (ev.dataTransfer.files.length) { ev.preventDefault(); setDragging(false); if (mode === "letter") setDropped(Array.from(ev.dataTransfer.files)); else openFiles(ev.dataTransfer.files); } }}
      >
        <div className="flex items-center gap-2 border-b border-border px-2 py-2 sm:px-3">
          <div role="group" aria-label={e.whatToFix} className="inline-flex rounded-lg bg-foreground/[0.07] p-1">
            {([["document", FileText, e.tabDocument], ["text", Type, e.tabText], ["letter", MailOpen, t.received.tab]] as const).map(([value, Icon, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
                className={cn(
                  "inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-md px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:px-2.5 sm:px-4",
                  mode === value ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4 max-sm:hidden" aria-hidden="true" /> {label}
              </button>
            ))}
          </div>
          <input
            ref={fileInput}
            id="file-input"
            type="file"
            multiple
            accept=".docx,.pdf,.txt,image/*,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            aria-label={t.doc.choose}
            className="hidden"
            onChange={(ev) => { openFiles(ev.target.files); ev.target.value = ""; }}
          />
          <Button variant="ghost" size="sm" className="ms-auto" onClick={() => setHistoryOpen(true)} aria-label={e.history}>
            <History />
            <span className="hidden sm:inline">{e.history}</span>
          </Button>
        </div>

        {mode === "document" && (
          <Suspense fallback={<div className="grid min-h-[340px] place-items-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>}>
            {batch ? <BatchWorkspace files={batch} onClose={() => setBatch(null)} onLimit={showLimit} />
              : opened ? (
                <DocumentWorkspace
                  key={opened.id}
                  document={opened.document}
                  name={opened.name}
                  sample={opened.sample}
                  earlier={opened.earlier}
                  onClose={() => setOpened(null)}
                  onLimit={showLimit}
                  onRemaining={updateChecks}
                />
              ) : <DropZone isOpening={opening} reading={reading} onChoose={() => fileInput.current?.click()} onSample={openSample} />}
          </Suspense>
        )}

        {letterSeen && (
          <div className={cn(mode !== "letter" && "hidden")}>
            <Suspense fallback={<div className="grid min-h-[340px] place-items-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>}>
              <LetterReader key={language} dropped={dropped} earlier={earlierLetter} onEarlierShown={() => setEarlierLetter(null)} onAnother={scrollToEditor} onLimit={showLimit} onRemaining={updateChecks} onReply={writeReply} />
            </Suspense>
          </div>
        )}

        <div className={cn("grid md:grid-cols-2", mode !== "text" && "hidden")}>
          {/* What the user wrote */}
          <div className={cn("flex min-w-0 flex-col", !hasResult && "md:col-span-2")}>
            <div className="flex h-12 items-center justify-between gap-3 px-4 sm:px-6">
              <label htmlFor="source" className="shrink-0 text-sm font-semibold">{e.yourText}</label>
              {hasInput && <IconButton label={t.buttons.clear} onClick={clear}><X className="h-4 w-4" /></IconButton>}
            </div>
            <div
              className={cn("h-[clamp(132px,19vh,200px)] cursor-text overflow-y-auto px-4 sm:px-6", hasResult ? "md:h-[clamp(220px,33vh,400px)]" : "md:h-[clamp(180px,26vh,300px)]")}
              onClick={() => sourceField.current?.focus({ preventScroll: true })}
            >
              <SourceField
                ref={sourceField}
                id="source"
                lang={language === "bg" ? "bg" : undefined}
                dir={input ? "auto" : undefined}
                spellCheck={false}
                value={input}
                parts={isUnchanged ? diff.original : undefined}
                activeId={activeId}
                readOnly={fixing}
                placeholder={e.placeholder}
                onChange={(ev) => editInput(ev.target.value)}
                onKeyDown={(ev) => { if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); fix(); } }}
              />
            </div>
            <div className="flex min-h-[72px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
              {hasInput ? (
                <p className="text-sm tabular-nums text-muted-foreground">{count(e.words, words)}</p>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={paste}><ClipboardPaste /> {e.paste}</Button>
                  <Button variant="ghost" size="sm" className="text-primary" onClick={tryExample}>{e.tryExample}</Button>
                </div>
              )}
              <Button
                variant="emerald"
                size="lg"
                className="shrink-0 px-5 text-[15px] max-sm:w-full sm:px-6"
                disabled={fixing || isDone}
                onClick={fix}
                title="Ctrl + Enter"
              >
                {fixing ? <Loader2 className="animate-spin" /> : isDone && <Check />}
                {fixing ? e.fixing : isDone ? e.done : e.fix}
              </Button>
            </div>
          </div>

          {/* What we give back */}
          {hasResult && <div ref={resultPane} className="flex min-w-0 animate-fade-in-up scroll-mt-20 lg:scroll-mt-24 flex-col border-t border-border bg-secondary/30 md:border-s md:border-t-0">
            <div className="flex h-12 items-center justify-between gap-3 px-4 sm:px-6">
              <h2 className="text-sm font-semibold">{e.correctedText}</h2>
              <p aria-live="polite" className="text-sm font-medium tabular-nums">
                {!fixing && diff.changes.length > 0 && <span className="text-primary">{count(e.fixes, applied)}</span>}
              </p>
            </div>
            <div className="max-h-[60vh] min-h-[140px] overflow-y-auto px-4 sm:px-6 md:h-[clamp(220px,33vh,400px)]">
              {fixing ? (
                <div className="space-y-4 pt-2.5" aria-hidden="true">
                  {[92, 100, 78, 60].map((width) => (
                    <div key={width} className="h-3 animate-pulse rounded-full bg-foreground/10" style={{ width: `${width}%` }} />
                  ))}
                </div>
              ) : (
                <div
                  key={run}
                  data-testid="result"
                  lang="bg"
                  dir="ltr"
                  className="whitespace-pre-wrap break-words text-base leading-7 md:text-[17px] md:leading-8"
                >
                  <CorrectedText
                    parts={diff.corrected}
                    reverted={reverted}
                    onActiveChange={setActiveId}
                    onToggle={toggleChange}
                    onKeep={keepChange}
                  />
                </div>
              )}
            </div>
            <div className="flex min-h-[72px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
              {fixing ? null : result.isExample ? (
                <p className="text-sm text-muted-foreground">{diff.rewritten ? e.rewritten : e.hint}</p>
              ) : (
                <>
                  <p className="hidden text-sm text-muted-foreground lg:block">
                    {diff.rewritten ? e.rewritten : diff.changes.length === 0 ? e.noFixes : e.hint}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 lg:ms-auto lg:shrink-0 lg:flex-nowrap">
                    <Button variant="outline" size="lg" className="px-4" onClick={copy}>
                      {copied ? <Check className="text-primary" /> : <Copy />} {copied ? e.copied : t.buttons.copy}
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="lg" className="px-4"><Download /> {e.download}</Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {([["docx", e.asDocx], ["pdf", e.asPdf], ["txt", e.asTxt]] as const).map(([kind, label]) => (
                          <DropdownMenuItem key={kind} className="cursor-pointer" onClick={() => download(kind)}>{label}</DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </>
              )}
            </div>
          </div>}
          {hasResult && readBack && <ReadBackRow readBack={readBack} />}
          {findings.length > 0 && (
            <div className="border-t border-border p-4 sm:px-6 md:col-span-2"><FindingsList findings={findings} /></div>
          )}
        </div>

        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-2xl border-2 border-dashed border-primary bg-card/95 text-lg font-semibold text-primary">
            {e.dropHere}
          </div>
        )}
      </div>

      {!isPro && (
        <p className="mt-4 text-center text-sm text-muted-foreground">
          {checks === 0 ? e.checksNone : count(e.checksLeft, checks)}
          {!user && checks > 0 && ` ${e.noAccount}`}
        </p>
      )}

      <LimitDialog kind={limit} onClose={() => setLimit(null)} />
      <HistoryDrawer
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        onSelect={openEarlier}
      />
    </section>
  );
};

const IconButton = ({ label, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
    {...props}
  />
);

export default Editor;
