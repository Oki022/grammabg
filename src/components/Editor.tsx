import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Check, ChevronDown, ClipboardPaste, Copy, Download, FileText, History, Loader2, Lock, Upload, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import HistoryDrawer from "@/components/HistoryDrawer";
import CorrectedText from "@/components/editor/CorrectedText";
import LimitDialog, { type LimitKind } from "@/components/editor/LimitDialog";
import SourceField from "@/components/editor/SourceField";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { getFingerprint, readQuota, saveQuota } from "@/lib/anonymousQuota";
import { readDocx, readPdf, saveDocx, savePdf, saveTxt, ScannedPdfError, toBase64 } from "@/lib/files";
import { FREE_TEXTS_PER_DAY } from "@/lib/plans";
import { composeText, diffTexts } from "@/lib/textDiff";
import { cn } from "@/lib/utils";

const FIX_TEXT_URL = "https://qpfrckcumebcvwljdxfw.supabase.co/functions/v1/fix-text";
const DRAFT_KEY = "grammabg-draft";

/** A real answer of the corrector, kept here so that trying it costs the visitor nothing. */
const EXAMPLE = {
  source: "Здравейте, изпращам договора който обсъдихме. Срока за подписване е петък. Незнам дали ще мога по-рано.",
  output: "Здравейте, изпращам договора, който обсъдихме. Срокът за подписване е петък. Не знам дали ще мога по-рано.",
};

const TONES = ["Standard", "Formal", "Friendly", "Academic"] as const;
type Tone = (typeof TONES)[number];
const toneKey = (tone: Tone) => tone.toLowerCase() as Lowercase<Tone>;

interface LoadedFile {
  file: File;
  kind: "docx" | "pdf";
}

interface Result {
  /** The text that was sent. The marks on the left are shown only while it is unchanged. */
  source: string;
  output: string;
  tone: Tone;
  isExample?: boolean;
  docx?: { base64: string; name: string };
}

const exampleResult: Result = { ...EXAMPLE, tone: "Standard", isExample: true };

const readDraft = () => {
  const shared = new URLSearchParams(window.location.search).get("text");
  return shared ?? sessionStorage.getItem(DRAFT_KEY) ?? "";
};

const countWords = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0);

const Editor = () => {
  const { user, isPro } = useAuth();
  const { t, language } = useLanguage();
  const e = t.editor;

  const [input, setInput] = useState(readDraft);
  const [loaded, setLoaded] = useState<LoadedFile | null>(null);
  const [tone, setTone] = useState<Tone>("Standard");
  const [result, setResult] = useState<Result>(exampleResult);
  const [reverted, setReverted] = useState<ReadonlySet<number>>(new Set());
  const [activeId, setActiveId] = useState<number | null>(null);
  /** Counts the results, so that the marks appear again for every new one. */
  const [run, setRun] = useState(0);

  const [fixing, setFixing] = useState(false);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [copied, setCopied] = useState(false);

  const [quota, setQuota] = useState(readQuota);
  const [usedToday, setUsedToday] = useState(0);
  const [wordUsed, setWordUsed] = useState(false);
  const [dialog, setDialog] = useState<LimitKind | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<any[]>([]);

  const fileInput = useRef<HTMLInputElement>(null);
  const sourceField = useRef<HTMLTextAreaElement>(null);
  const resultPane = useRef<HTMLDivElement>(null);

  const diff = useMemo(() => diffTexts(result.source, result.output), [result.source, result.output]);
  const finalText = useMemo(() => composeText(diff.corrected, reverted), [diff, reverted]);

  const isUnchanged = input === result.source && tone === result.tone;
  const showsExampleOnly = !!result.isExample && input !== result.source;
  const hasInput = !!input.trim();
  const checksLeft = user ? Math.max(0, FREE_TEXTS_PER_DAY - usedToday) : quota.text;
  const outOfTexts = !isPro && !!user && checksLeft === 0 && loaded?.kind !== "docx";

  useEffect(() => {
    sessionStorage.setItem(DRAFT_KEY, loaded ? "" : input);
  }, [input, loaded]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("payment") === "success") toast.success(e.creditsAdded, { duration: 5000 });
    if (params.has("payment") || params.has("text")) {
      window.history.replaceState({}, "", window.location.pathname + window.location.hash);
    }
    // Runs once: it only reads the address the page was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setWordUsed(false);
    if (!user) return;
    supabase.from("user_credits" as any).select("credits").eq("user_id", user.id).single()
      .then(({ data }: any) => { if (data) setUsedToday(FREE_TEXTS_PER_DAY - data.credits); });
  }, [user, isPro]);

  const show = (next: Result) => {
    setReverted(new Set());
    setActiveId(null);
    setResult(next);
    setRun((n) => n + 1);
  };

  const editInput = (text: string) => {
    setInput(text);
    if (!text && result.isExample) show(exampleResult);
  };

  const clear = () => {
    setInput("");
    setLoaded(null);
    show(exampleResult);
    sourceField.current?.focus();
  };

  const tryExample = () => {
    setLoaded(null);
    setTone("Standard");
    setInput(EXAMPLE.source);
    show({ ...exampleResult });
  };

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setInput(text);
      sourceField.current?.focus();
    } catch {
      toast.error(e.errors.paste);
      sourceField.current?.focus();
    }
  };

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    const name = file.name.toLowerCase();
    const kind = name.endsWith(".docx") ? "docx" : name.endsWith(".pdf") ? "pdf" : null;
    if (!kind) { toast.error(e.errors.type); return; }
    if (kind === "pdf" && !isPro) { setDialog("pdf"); return; }
    if (kind === "docx" && !isPro && (user ? wordUsed : quota.word === 0)) { setDialog(user ? "word" : "anonWord"); return; }

    setReading(true);
    try {
      const text = kind === "docx" ? await readDocx(file) : await readPdf(file);
      setLoaded({ file, kind });
      setTone("Standard");
      setInput(text);
      show(exampleResult);
    } catch (error) {
      toast.error(error instanceof ScannedPdfError ? e.errors.scanned : e.errors[kind]);
    } finally {
      setReading(false);
    }
  };

  const showLimit = (reason: string | undefined, resetAt: string | undefined) => {
    if (reason === "text_limit_buy_more") setDialog("textCredits");
    else if (reason === "word_limit_buy_more") setDialog("wordCredits");
    else if (reason === "pdf_limit_buy_more") setDialog("pdfCredits");
    else if (reason === "pdf_pro_only") setDialog("pdf");
    else if (reason === "daily_word_limit") { setWordUsed(true); setDialog("word"); }
    else if (user) { setUsedToday(FREE_TEXTS_PER_DAY); setDialog("text"); }
    else {
      setQuota(saveQuota(reason?.includes("word") ? { ...quota, word: 0, resetAt } : { ...quota, text: 0, resetAt }));
      setDialog(reason?.includes("word") ? "anonWord" : "anon");
    }
  };

  const fix = async () => {
    if (fixing || reading) return;
    if (!hasInput) { sourceField.current?.focus(); return; }
    if (outOfTexts) { setDialog("text"); return; }

    setFixing(true);
    const isDocx = loaded?.kind === "docx";
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const payload = isDocx
        ? { fileBase64: await toBase64(loaded.file), fileName: loaded.file.name, isFile: true }
        : { text: input, isFile: loaded?.kind === "pdf", fileName: loaded?.kind === "pdf" ? "document.pdf" : undefined };

      const res = await fetch(FIX_TEXT_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({ ...payload, tone, fingerprint: await getFingerprint() }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 429 || data.limitReason) { showLimit(data.limitReason, data.resetAt); return; }
      if (!res.ok || data.error || typeof data.result !== "string") {
        toast.error(res.status === 401 || res.status === 403 ? t.errors.unauthorized : t.errors.generic);
        return;
      }

      const output = data.result.replace(/\r\n/g, "\n").trim();
      const baseName = loaded?.file.name.replace(/\.docx$/i, "");
      show({
        source: input,
        output,
        tone,
        docx: isDocx && data.fileResult
          ? { base64: data.fileResult, name: `${baseName} (${language === "bg" ? "поправен" : "corrected"}).docx` }
          : undefined,
      });

      if (data.anonRemaining) setQuota(saveQuota(data.anonRemaining));
      if (isDocx && !isPro) setWordUsed(true);
      if (!isDocx) setUsedToday((n) => n + 1);
      if (user && isPro) {
        await supabase.from("history" as any).insert({ user_id: user.id, original_text: input, fixed_text: output, tone });
      }
      if (window.innerWidth < 768) resultPane.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch {
      toast.error(t.errors.network);
    } finally {
      setFixing(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(finalText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(e.errors.copy);
    }
  };

  const downloadPdf = async () => {
    if (!isPro) { setDialog("pdf"); return; }
    try {
      await savePdf(finalText, "GrammaBG.pdf");
    } catch {
      toast.error(e.errors.download);
    }
  };

  const openHistory = async () => {
    if (!isPro) { setDialog("history"); return; }
    const { data } = await supabase.from("history" as any).select("*").eq("user_id", user!.id)
      .order("created_at", { ascending: false }).limit(20);
    setHistory(data ?? []);
    setHistoryOpen(true);
  };

  const toggleChange = (id: number) =>
    setReverted((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const applied = diff.changes.length - reverted.size;
  const words = countWords(input);
  const isDone = hasInput && isUnchanged;

  return (
    <section id="editor" aria-label={t.nav.editor} className="page-width scroll-mt-20 pb-20 md:pb-24">
      <div
        className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-card-premium"
        onDragOver={(ev) => { ev.preventDefault(); setDragging(true); }}
        onDragLeave={(ev) => { if (!ev.currentTarget.contains(ev.relatedTarget as Node)) setDragging(false); }}
        onDrop={(ev) => { ev.preventDefault(); setDragging(false); openFile(ev.dataTransfer.files[0]); }}
      >
        <div className="flex items-center gap-1 border-b border-border px-2 py-2 sm:px-3">
          <Button variant="ghost" size="sm" onClick={() => fileInput.current?.click()} disabled={reading || fixing}>
            {reading ? <Loader2 className="animate-spin" /> : <Upload />}
            {reading ? e.reading : (
              <>
                <span className="sm:hidden">{t.buttons.upload}</span>
                <span className="hidden sm:inline">{e.upload}</span>
              </>
            )}
          </Button>
          <input
            ref={fileInput}
            id="file-input"
            type="file"
            accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            aria-label={e.upload}
            className="hidden"
            onChange={(ev) => { openFile(ev.target.files?.[0]); ev.target.value = ""; }}
          />
          {!loaded && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" disabled={fixing}>
                  <span className="hidden text-muted-foreground sm:inline">{t.labels.tone}:</span>
                  {t.tones[toneKey(tone)]}
                  <ChevronDown className="opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuRadioGroup value={tone} onValueChange={(value) => setTone(value as Tone)}>
                  {TONES.map((value) => (
                    <DropdownMenuRadioItem key={value} value={value} className="cursor-pointer">
                      {t.tones[toneKey(value)]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Button variant="ghost" size="sm" className="ml-auto" onClick={openHistory} aria-label={e.history}>
            <History />
            <span className="hidden sm:inline">{e.history}</span>
            {!isPro && <Lock className="!size-3 opacity-60" />}
          </Button>
        </div>

        <div className="grid md:grid-cols-2">
          {/* What the user wrote */}
          <div className="flex min-w-0 flex-col">
            <div className="flex h-12 items-center justify-between gap-3 px-4 sm:px-6">
              <label htmlFor="source" className="shrink-0 text-sm font-semibold">{e.yourText}</label>
              {loaded ? (
                <span className="flex min-w-0 items-center gap-1.5 rounded-lg bg-secondary py-1 pl-2.5 pr-1 text-sm">
                  <FileText className="h-4 w-4 shrink-0 text-primary" />
                  <span className="truncate">{loaded.file.name}</span>
                  <IconButton label={e.removeFile} onClick={clear}><X className="h-4 w-4" /></IconButton>
                </span>
              ) : hasInput && (
                <IconButton label={t.buttons.clear} onClick={clear}><X className="h-4 w-4" /></IconButton>
              )}
            </div>
            <div
              className="h-[200px] cursor-text overflow-y-auto px-4 sm:px-6 md:h-[clamp(220px,33vh,400px)]"
              onClick={() => sourceField.current?.focus({ preventScroll: true })}
            >
              <SourceField
                ref={sourceField}
                id="source"
                lang="bg"
                spellCheck={false}
                value={input}
                parts={input === result.source ? diff.original : undefined}
                activeId={activeId}
                readOnly={fixing || loaded?.kind === "docx"}
                placeholder={e.placeholder}
                onChange={(ev) => editInput(ev.target.value)}
                onKeyDown={(ev) => { if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); fix(); } }}
              />
            </div>
            <div className="flex min-h-[72px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
              {hasInput ? (
                <p className="text-sm tabular-nums text-muted-foreground">{words} {words === 1 ? e.word : e.words}</p>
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
                disabled={fixing || reading || (isDone && !outOfTexts)}
                onClick={fix}
                title="Ctrl + Enter"
              >
                {fixing ? <Loader2 className="animate-spin" /> : isDone && <Check />}
                {fixing ? e.fixing : isDone ? e.done : outOfTexts ? e.upgradeToPro : e.fix}
              </Button>
            </div>
          </div>

          {/* What we give back */}
          <div ref={resultPane} className="flex min-w-0 scroll-mt-20 flex-col border-t border-border bg-secondary/30 md:border-l md:border-t-0">
            <div className="flex h-12 items-center justify-between gap-3 px-4 sm:px-6">
              <h2 className="text-sm font-semibold">{e.correctedText}</h2>
              <p aria-live="polite" className="text-sm font-medium tabular-nums">
                {fixing ? null : showsExampleOnly ? (
                  <span className="rounded-md bg-secondary px-2 py-1 text-muted-foreground">{e.example}</span>
                ) : diff.changes.length > 0 && (
                  <span className="text-primary">{applied} {applied === 1 ? e.fixOne : e.fixMany}</span>
                )}
              </p>
            </div>
            <div className="min-h-[140px] max-h-[60vh] overflow-y-auto px-4 sm:px-6 md:h-[clamp(220px,33vh,400px)]">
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
                  className="whitespace-pre-wrap break-words text-base leading-7 md:text-[17px] md:leading-8"
                >
                  <CorrectedText
                    parts={diff.corrected}
                    reverted={reverted}
                    onActiveChange={setActiveId}
                    onToggle={result.docx ? undefined : toggleChange}
                  />
                </div>
              )}
            </div>
            <div className="flex min-h-[72px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
              {fixing ? null : showsExampleOnly || (result.isExample && isDone) ? (
                <p className="text-sm text-muted-foreground">{e.hint}</p>
              ) : (
                <>
                  <p className="hidden text-sm text-muted-foreground lg:block">
                    {diff.rewritten ? e.rewritten : diff.changes.length === 0 ? e.noFixes : e.hint}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 lg:ml-auto lg:shrink-0 lg:flex-nowrap">
                    <Button variant="outline" size="lg" className="px-4" onClick={copy}>
                      {copied ? <Check className="text-primary" /> : <Copy />} {copied ? e.copied : t.buttons.copy}
                    </Button>
                    {result.docx ? (
                      <Button variant="emerald" size="lg" className="px-4" onClick={() => saveDocx(result.docx!.base64, result.docx!.name)}>
                        <Download /> {e.downloadWord}
                      </Button>
                    ) : (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="outline" size="lg" className="px-4"><Download /> {e.download}</Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem className="cursor-pointer" onClick={() => saveTxt(finalText, "GrammaBG.txt")}>{e.asTxt}</DropdownMenuItem>
                          <DropdownMenuItem className="cursor-pointer" onClick={downloadPdf}>
                            {e.asPdf} {!isPro && <Lock className="ml-auto h-3 w-3 opacity-60" />}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-2xl border-2 border-dashed border-primary bg-card/95 text-lg font-semibold text-primary">
            {e.dropHere}
          </div>
        )}
      </div>

      {!isPro && (
        <p className="mt-4 text-center text-sm text-muted-foreground">
          {checksLeft === 0 ? e.checksNone : checksLeft === 1 ? e.checksLeftOne : e.checksLeft.replace("{n}", String(checksLeft))}
          {!user && checksLeft > 0 && ` ${e.noAccount}`}
        </p>
      )}

      <LimitDialog kind={dialog} onClose={() => setDialog(null)} />
      <HistoryDrawer
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        history={history}
        onSelect={(item) => {
          const savedTone = TONES.includes(item.tone) ? item.tone : "Standard";
          setLoaded(null);
          setTone(savedTone);
          setInput(item.original_text);
          show({ source: item.original_text, output: item.fixed_text, tone: savedTone });
        }}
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
