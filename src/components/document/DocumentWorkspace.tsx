import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Download, FileText, Loader2, TriangleAlert, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import ChangeCard from "@/components/editor/ChangeCard";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { FixingProgress } from "@/components/FixingProgress";
import { correctBlocks, piecesWithin, LimitError, NetworkError, SignedOutError, SlowError, type BlocksResult } from "@/lib/corrector";
import { applyChanges, type DocumentChange } from "@/lib/document/changes";
import { isEdit, overlaps, placeOf, withEdits, writeAt, type Place } from "@/lib/document/edits";
import { baseName, checkOpenDocument, countPages, findChanges, type OpenDocument, type OpenDocumentDiff } from "@/lib/document/open";
import { saveBlob } from "@/lib/files";
import { saveToHistory } from "@/lib/history";
import { isKept, keepWord, readKeptWords } from "@/lib/keptWords";
import { FREE_PAGES, PRO_PAGES, REQUEST_CHARS } from "@/lib/plans";
import type { Remaining } from "@/lib/usage";
import { cn } from "@/lib/utils";
import FindingEditor, { EditedPlaces } from "./FindingEditor";
import FindingsList from "./FindingsList";
import PdfPages from "./PdfPages";
import type { PageViewHandle } from "./types";
import WordPages from "./WordPages";

interface Props {
  document: OpenDocument;
  name: string;
  /** The ready answer for the sample document, so that trying it costs the visitor nothing. */
  sample?: string[];
  /** The corrected paragraphs, when the document comes from the history. */
  earlier?: string[];
  onClose: () => void;
  onLimit: (reason: string) => void;
  onRemaining: (remaining: Remaining | undefined) => void;
}

const NO_CHANGES: DocumentChange[] = [];

/** One open document: its pages on the left, everything that was found on the right. */
const DocumentWorkspace = ({ document: doc, name, sample, earlier, onClose, onLimit, onRemaining }: Props) => {
  const { user, isPro } = useAuth();
  const { t, language, count } = useLanguage();
  const d = t.doc;

  const [result, setResult] = useState<OpenDocumentDiff | null>(() => (earlier ? findChanges(doc, earlier) : null));
  const [reverted, setReverted] = useState<ReadonlySet<number>>(new Set());
  const [progress, setProgress] = useState<number | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [selected, setSelected] = useState<{ id: number; element: Element } | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  /** What the user wrote in the marked places. */
  const [edits, setEdits] = useState<DocumentChange[]>(NO_CHANGES);
  const [editing, setEditing] = useState<{ place: Place; element: Element } | null>(null);
  const [saving, setSaving] = useState(false);
  const [list, setList] = useState<"changes" | "findings">("changes");
  const pages = useRef<PageViewHandle>(null);
  const panel = useRef<HTMLDivElement>(null);

  const { blocks } = doc.file;
  const report = useMemo(() => checkOpenDocument(doc, edits), [doc, edits]);
  const pageCount = useMemo(() => countPages(blocks), [blocks]);
  const changes = useMemo(() => withEdits(result?.changes ?? NO_CHANGES, edits).filter((change) => !isEdit(change)), [result, edits]);
  const shown = useMemo(() => withEdits(changes, edits), [changes, edits]);
  const rightEdits = edits.filter((edit) => !report.findings.some((finding) => overlaps(finding, edit)));
  const applied = useMemo(() => changes.filter((change) => !reverted.has(change.id)), [changes, reverted]);
  const maxPages = isPro ? PRO_PAGES : FREE_PAGES;
  const isTooLong = pageCount > maxPages;
  const maxChars = REQUEST_CHARS * (maxPages / FREE_PAGES);
  /** Where the checked part of a long document ends. Its own pages rarely hold exactly 1800 letters. */
  const reach = useMemo(() => {
    if (!isTooLong) return "";
    const pieces = piecesWithin(blocks, maxChars);
    if (!pieces.length) return "";
    if (doc.kind === "pdf") return d.reachPdf.replace("{n}", String(doc.file.pageOf(pieces[pieces.length - 1].block))).replace("{all}", String(doc.file.pageCount));
    const length = (texts: string[]) => texts.reduce((sum, text) => sum + text.length, 0);
    return d.reachWord.replace("{n}", String(Math.max(1, Math.floor((length(pieces.map((piece) => piece.text)) / length(blocks)) * 100))));
  }, [isTooLong, blocks, maxChars, doc, d]);
  const isFixing = progress !== null;
  // On a picture of a page the words cannot be changed, only marked.
  const isPicture = doc.kind === "pdf" && !doc.file.hasText;
  const main = isPicture ? "marked" : "clean";
  const saveMain = doc.kind === "docx" ? d.saveWord : isPicture ? d.saveMarkedPdf : d.savePdf;
  // A Word file has no fixed pages before it is printed.
  const sheets = doc.kind === "pdf" ? doc.file.pageSizes.length : 0;

  useEffect(() => () => { if (doc.kind === "pdf") doc.file.close(); }, [doc]);

  const fix = async () => {
    if (isFixing) return;
    setProgress(0);
    try {
      let answer: BlocksResult;
      if (sample) {
        await new Promise((resolve) => setTimeout(resolve, 700));
        answer = { corrected: sample, complete: true };
      } else {
        answer = await correctBlocks(blocks, {
          maxChars,
          onProgress: setProgress,
        });
      }
      const kept = readKeptWords();
      const diff = findChanges(doc, answer.corrected);
      setReverted(new Set(diff.changes.filter((change) => isKept(kept, change.original)).map((change) => change.id)));
      setResult(diff);
      setShowOriginal(false);
      onRemaining(answer.remaining);
      if (answer.failure instanceof LimitError) onLimit(answer.failure.reason);
      if (!answer.complete) toast.warning(d.incomplete, { duration: 8000 });
      if (!sample) {
        const text = (parts: string[]) => parts.filter((part) => part.trim()).join("\n");
        saveToHistory({ kind: "document", title: name, original: text(blocks), corrected: text(applyChanges(blocks, withEdits(diff.changes, edits))) }, user?.id);
      }
    } catch (error) {
      if (error instanceof LimitError) onLimit(error.reason);
      else toast.error(error instanceof SlowError ? t.errors.slow : error instanceof NetworkError ? t.errors.network : error instanceof SignedOutError ? t.errors.unauthorized : t.errors.generic, { duration: 20_000 });
    } finally {
      setProgress(null);
    }
  };

  const toggle = (id: number) =>
    setReverted((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const keep = (change: DocumentChange) => {
    const kept = keepWord(change.original);
    setReverted((current) => new Set([...current, ...changes.filter((other) => isKept(kept, other.original)).map((other) => other.id)]));
    toast.success(t.editor.wordKept.replace("{word}", change.original));
  };

  const explain = (change: DocumentChange) => {
    if (isEdit(change)) return t.findings.edit.done;
    const kind = t.editor.kinds[change.kind];
    return `${kind.label}. ${kind.rule}`;
  };

  const save = async (kind: "clean" | "tracked" | "marked" | "text") => {
    setSaving(true);
    const written = withEdits(applied, edits);
    try {
      const file = `${baseName(name)} (${kind === "tracked" || kind === "marked" ? d.suffixMarked : d.suffixClean})`;
      if (doc.kind === "docx") {
        const mode = kind === "tracked" ? "tracked" : "clean";
        saveBlob(await doc.file.build(written, mode, { explain }), `${file}.docx`);
      } else if (kind === "marked") {
        saveBlob(await doc.file.build(written, explain), `${file}.pdf`);
      } else if (kind === "clean") {
        const { blob, marked } = await doc.file.buildClean(written, explain);
        saveBlob(blob, `${file}.pdf`);
        if (marked) toast.info(d.someMarked, { duration: 10_000 });
      } else {
        const { createDocx, DOCX_MIME } = await import("@/lib/document/docx");
        saveBlob(new Blob([(await createDocx(applyChanges(blocks, written))) as BlobPart], { type: DOCX_MIME }), `${file}.docx`);
      }
    } catch {
      toast.error(t.editor.errors.download);
    } finally {
      setSaving(false);
    }
  };

  const openPlace = (place: Place, element: Element | undefined) => {
    if (!element || isFixing) return;
    closeCard();
    setEditing({ place: placeOf(place, edits), element });
  };
  const openFinding = (index: number, element: Element | undefined) => openPlace(report.findings[index], element);

  const select = (id: number, element: Element) => {
    const edit = edits.find((one) => one.id === id);
    if (edit) return openPlace(edit, element);
    setSelected({ id, element });
    setActiveId(id);
  };
  const closeCard = () => {
    setSelected(null);
    setActiveId(null);
  };

  const view = {
    ref: pages,
    changes: shown,
    reverted,
    findings: report.findings,
    showOriginal,
    activeId,
    onSelect: select,
    onSelectFinding: openFinding,
    onError: () => toast.error(t.editor.errors[doc.kind]),
  };
  const hasBoth = changes.length > 0 && report.findings.length + edits.length > 0;
  const selectedChange = selected && changes.find((change) => change.id === selected.id);
  const { ibans, ids, dates, amounts } = report.checked;
  const checkedNumbers = [[d.checkedIbans, ibans], [d.checkedIds, ids], [d.checkedDates, dates], [d.checkedAmounts, amounts]]
    .filter(([, count]) => count).map(([label, count]) => `${label}: ${count}`).join(", ");

  return (
    <div data-testid="workspace">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-3 py-2 sm:px-4">
        <span className="flex min-w-0 max-w-full flex-1 items-center gap-2 text-sm">
          <FileText className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate font-medium">{name}</span>
          {sheets > 0 && <span className="shrink-0 text-muted-foreground max-sm:hidden">{count(d.pages, sheets)}</span>}
        </span>
        {result && changes.length > 0 && (
          <div role="group" aria-label={d.view} className="inline-flex rounded-lg bg-foreground/[0.07] p-0.5">
            {[true, false].map((original) => (
              <button
                key={String(original)}
                type="button"
                aria-pressed={showOriginal === original}
                onClick={() => { setShowOriginal(original); closeCard(); }}
                className={cn(
                  "h-8 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  showOriginal === original ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {original ? t.document.before : t.document.after}
              </button>
            ))}
          </div>
        )}
        <Button variant="ghost" size="sm" className="max-sm:px-2" onClick={onClose} aria-label={d.close}><X /> <span className="max-sm:hidden">{d.close}</span></Button>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_340px]">
        <div dir="ltr" className="max-h-[62vh] overflow-auto overscroll-contain bg-[#e9eeeb] p-2 dark:bg-[#0c1511] sm:p-4 lg:h-[min(74vh,860px)] lg:max-h-none">
          {doc.kind === "docx" ? <WordPages {...view} file={doc.file} /> : <PdfPages {...view} file={doc.file} />}
        </div>

        <aside ref={panel} className="flex min-h-0 flex-col border-t border-border lg:h-[min(74vh,860px)] lg:border-s lg:border-t-0">
          <div className="space-y-5 p-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">
            {!result && (
              <div>
                <h2 className="text-lg font-semibold">{isFixing ? t.editor.fixing : d.readyTitle}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{isTooLong ? `${d.tooLong.replace("{n}", String(maxPages))} ${reach}` : sample ? d.sampleDesc : d.readyDesc}</p>
                {isFixing && <FixingProgress progress={progress} />}
              </div>
            )}
            {earlier && <p className="text-pretty text-sm text-muted-foreground">{d.earlier}</p>}
            {result && !hasBoth && (
              <div aria-live="polite">
                <h2 className="text-lg font-semibold">
                  {changes.length === 0 ? t.editor.noFixes : count(t.editor.fixes, applied.length)}
                </h2>
                {changes.length > 0 && <p className="mt-1 text-sm text-muted-foreground">{d.resultHint}</p>}
              </div>
            )}

            {hasBoth && (
              <div role="group" aria-label={d.found} className="grid grid-cols-2 rounded-lg bg-foreground/[0.07] p-1">
                {([["changes", d.changes, applied.length], ["findings", d.toCheck, report.findings.length]] as const).map(([value, label, count]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={list === value}
                    onClick={() => setList(value)}
                    className={cn(
                      "h-9 rounded-md text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      list === value ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label} <span className={cn("ms-1 tabular-nums", value === "findings" ? "text-[#8a5604] dark:text-[#f0b445]" : "text-primary")}>{count}</span>
                  </button>
                ))}
              </div>
            )}
            {(!hasBoth || list === "findings") && <>
              <FindingsList canEdit findings={report.findings} onShow={(index) => { setShowOriginal(false); openFinding(index, pages.current?.showFinding(index)); }} />
              <EditedPlaces edits={rightEdits} onOpen={(edit) => { setShowOriginal(false); openPlace(edit, pages.current?.showChange(edit.id)); }} />
            </>}
            {!report.findings.length && checkedNumbers && (
              <p className="flex gap-2 text-sm text-muted-foreground">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> {checkedNumbers}. {d.checkedOk}
              </p>
            )}

            {doc.kind === "pdf" && doc.file.scannedPages.size > 0 && <p className="text-sm text-muted-foreground">{d.scanNote}{doc.file.unreadPages > 0 && ` ${d.scanLimit.replace("{n}", String(doc.file.scannedPages.size))}`}{!!result?.unclear && ` ${d.unclear.replace("{n}", String(result.unclear))}`}</p>}
            {!!result?.skipped && <p className="text-sm text-muted-foreground">{d.skipped.replace("{n}", String(result.skipped))}</p>}
            {changes.length > 0 && (!hasBoth || list === "changes") && (
              <ul className="-mx-2">
                {changes.map((change) => {
                  const isOff = reverted.has(change.id);
                  return (
                    <li key={change.id} data-testid="change" className={cn("group flex items-center gap-1 rounded-lg pe-1 hover:bg-secondary/70", activeId === change.id && "bg-secondary")}>
                      <button
                        type="button"
                        onClick={() => { setShowOriginal(false); setActiveId(change.id); pages.current?.showChange(change.id); }}
                        className="min-w-0 flex-1 rounded-lg px-2 py-2 text-start text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className={cn("block break-words", isOff && "opacity-60")}><bdi lang="bg" dir="ltr">
                          {change.original && <span className={cn(!isOff && "text-destructive line-through decoration-destructive/60 dark:text-[#ff8f86]")}>{change.original}</span>}
                          {!isOff && <span className="font-semibold text-primary"> {change.corrected}</span>}
                          {isOff && !change.original && change.corrected}
                        </bdi></span>
                        <span className="block text-xs text-muted-foreground">{isOff ? d.keptMine : t.editor.kinds[change.kind].label}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggle(change.id)}
                        aria-label={`${isOff ? t.editor.reapply : t.editor.revert}: ${change.original || change.corrected}`}
                        title={isOff ? t.editor.reapply : t.editor.revert}
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {isOff ? <Check className="h-4 w-4" /> : <Undo2 className="h-4 w-4" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="space-y-2 border-t border-border bg-card p-4 max-lg:sticky max-lg:bottom-0">
            {result && isTooLong && (
              <p data-testid="only-first" className="flex gap-2 rounded-lg border border-[#e3b75a]/60 bg-[#fff6df] px-3 py-2 text-sm font-medium text-[#2b2412] dark:border-[#7a5c1c] dark:bg-[#2d2410] dark:text-[#f6ecd4]">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{d.onlyFirst.replace("{n}", String(maxPages))} {reach}</span>
              </p>
            )}
            {!result ? (
              <Button variant="emerald" size="lg" className="w-full text-[15px]" onClick={fix} disabled={isFixing}>
                {isFixing && <Loader2 className="animate-spin" />}
                {isFixing ? `${t.editor.fixing}${progress ? ` ${Math.round(progress * 100)}%` : ""}` : isTooLong ? d.fixFirst.replace("{n}", String(maxPages)) : d.fix}
              </Button>
            ) : shown.length > 0 && (
              <>
                <Button variant="emerald" size="lg" className="w-full text-[15px]" disabled={saving} onClick={() => save(main)}>
                  <Download /> {saveMain}
                </Button>
                {!isPicture && (
                  <Button variant="outline" size="lg" className="w-full text-[15px]" disabled={saving} onClick={() => save(doc.kind === "docx" ? "tracked" : "marked")}>
                    {doc.kind === "docx" ? d.saveTracked : d.saveMarkedPdf}
                  </Button>
                )}
                {doc.kind === "pdf" && (
                  <Button variant={isPicture ? "outline" : "ghost"} size={isPicture ? "lg" : "sm"} className="w-full text-[15px]" disabled={saving} onClick={() => save("text")}>
                    {d.saveText}
                  </Button>
                )}
                <p className="text-xs text-muted-foreground">{doc.kind === "docx" ? d.trackedHint : isPicture ? d.scanHint : d.pdfHint}</p>
              </>
            )}
            {!result && edits.length > 0 && !isFixing && (
              <Button variant="outline" size="lg" className="w-full text-[15px]" disabled={saving} onClick={() => save(main)}>
                <Download /> {saveMain}
              </Button>
            )}
            {!result && isTooLong && !isPro && (
              <Button variant="outline" size="lg" className="w-full text-[15px]" onClick={() => onLimit("long")}>{d.fixAll}</Button>
            )}
          </div>
        </aside>
      </div>

      <Popover open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        {editing && <PopoverAnchor virtualRef={{ current: editing.element }} />}
        <PopoverContent align="start" sideOffset={10} collisionPadding={16} className="w-80 max-w-[calc(100vw-2rem)] rounded-xl p-4" lang={language}>
          {editing && (
            <FindingEditor
              doc={doc}
              place={editing.place}
              edits={edits}
              onSave={(text) => { setEdits(writeAt(blocks, editing.place, text, edits)); setEditing(null); }}
            />
          )}
        </PopoverContent>
      </Popover>

      <Popover open={!!selectedChange} onOpenChange={(open) => !open && closeCard()}>
        {selected && <PopoverAnchor virtualRef={{ current: selected.element }} />}
        <PopoverContent align="start" sideOffset={8} collisionPadding={16} className="w-72 rounded-xl p-4" lang={language}>
          {selectedChange && (
            <ChangeCard
              change={selectedChange}
              isReverted={reverted.has(selectedChange.id)}
              onToggle={() => { toggle(selectedChange.id); closeCard(); }}
              onKeep={() => { keep(selectedChange); closeCard(); }}
            />
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
};

export default DocumentWorkspace;
