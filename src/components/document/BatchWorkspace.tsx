import { useState } from "react";
import { Check, Download, FileText, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { correctBlocks, LimitError } from "@/lib/corrector";
import { applyChanges, type DocumentChange } from "@/lib/document/changes";
import { baseName, checkOpenDocument, countPages, findChanges, openDocument } from "@/lib/document/open";
import { saveBlob } from "@/lib/files";
import { saveToHistory } from "@/lib/history";
import { isKept, readKeptWords } from "@/lib/keptWords";
import { PAGE_CHARS, PRO_PAGES } from "@/lib/plans";

interface Row {
  file: File;
  status: "waiting" | "working" | "done" | "failed";
  /** Some of its paragraphs were not checked. */
  partial?: boolean;
  fixes?: number;
  findings?: number;
  result?: { name: string; blob: Blob };
}

interface Props {
  files: File[];
  onClose: () => void;
  onLimit: (reason: string) => void;
}

/** Several documents one after the other, saved together. Part of Pro. */
const BatchWorkspace = ({ files, onClose, onLimit }: Props) => {
  const { user } = useAuth();
  const { t, count } = useLanguage();
  const d = t.doc;
  const [rows, setRows] = useState<Row[]>(() => files.map((file) => ({ file, status: "waiting" })));
  const [running, setRunning] = useState(false);
  const done = rows.filter((row) => row.result);
  const isFinished = rows.every((row) => row.status === "done" || row.status === "failed");

  const explain = (change: DocumentChange) => `${t.editor.kinds[change.kind].label}. ${t.editor.kinds[change.kind].rule}`;

  const run = async () => {
    setRunning(true);
    const kept = readKeptWords();
    const update = (index: number, part: Partial<Row>) => setRows((all) => all.map((row, i) => (i === index ? { ...row, ...part } : row)));
    for (const [index, { file, status }] of rows.entries()) {
      if (status === "done") continue;
      update(index, { status: "working" });
      try {
        const doc = await openDocument(file);
        const { blocks } = doc.file;
        const { corrected, complete, failure } = await correctBlocks(blocks, { maxChars: PRO_PAGES * PAGE_CHARS });
        const changes = findChanges(doc, corrected).changes.filter((change) => !isKept(kept, change.original));
        const isWord = doc.kind === "docx";
        const { blob, marked } = doc.kind === "docx"
          ? { blob: await doc.file.build(changes, "clean", { explain }), marked: 0 }
          : await doc.file.buildClean(changes, explain);
        const suffix = marked && marked === changes.length ? d.suffixMarked : d.suffixClean;
        const findings = checkOpenDocument(doc).findings.length;
        if (doc.kind === "pdf") doc.file.close();
        update(index, {
          status: "done",
          partial: !complete || countPages(blocks) > PRO_PAGES,
          fixes: changes.length,
          findings,
          result: { name: `${baseName(file.name)} (${suffix}).${isWord ? "docx" : "pdf"}`, blob },
        });
        const text = (parts: string[]) => parts.filter((part) => part.trim()).join("\n");
        saveToHistory({ kind: "document", title: file.name, original: text(blocks), corrected: text(applyChanges(blocks, changes)) }, user?.id);
        if (failure instanceof LimitError) { onLimit(failure.reason); break; }
      } catch (error) {
        update(index, { status: "failed" });
        if (error instanceof LimitError) { onLimit(error.reason); break; }
      }
    }
    setRunning(false);
  };

  const saveAll = async () => {
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      done.forEach(({ result }, i) => {
        const taken = zip.file(result!.name);
        zip.file(taken ? `${i + 1} ${result!.name}` : result!.name, result!.blob);
      });
      saveBlob(await zip.generateAsync({ type: "blob" }), "GrammaBG.zip");
    } catch {
      toast.error(t.editor.errors.download);
    }
  };

  return (
    <div data-testid="batch" className="p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{d.batchTitle.replace("{n}", String(files.length))}</h2>
        <Button variant="ghost" size="sm" onClick={onClose} disabled={running}><X /> {d.close}</Button>
      </div>
      <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
        {rows.map(({ file, status, partial, fixes, findings, result }, i) => (
          <li key={i} className="flex min-h-14 items-center gap-3 px-4 py-2 text-sm">
            <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
            {status === "working" && <Loader2 className="h-4 w-4 animate-spin text-primary" aria-label={t.editor.fixing} />}
            {status === "failed" && <span className="text-destructive">{d.batchFailed}</span>}
            {status === "done" && (
              <span className="flex items-center gap-3 tabular-nums">
                {partial && <span className="text-destructive">{d.batchPartial}</span>}
                {!!findings && <span className="text-[#9a6206] dark:text-[#f0b445]">{d.toCheck}: {findings}</span>}
                <span className="flex items-center gap-1.5 text-primary"><Check className="h-4 w-4" /> {count(t.editor.fixes, fixes)}</span>
                <Button variant="ghost" size="sm" aria-label={`${t.editor.download}: ${file.name}`} onClick={() => saveBlob(result!.blob, result!.name)}><Download /></Button>
              </span>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {isFinished ? (
          <Button variant="emerald" size="lg" className="px-5" onClick={saveAll} disabled={!done.length}><Download /> {d.saveAll}</Button>
        ) : (
          <Button variant="emerald" size="lg" className="px-5" onClick={run} disabled={running}>
            {running && <Loader2 className="animate-spin" />} {running ? t.editor.fixing : d.fixBatch}
          </Button>
        )}
        <p className="text-sm text-muted-foreground">{d.batchHint}</p>
      </div>
    </div>
  );
};

export default BatchWorkspace;
