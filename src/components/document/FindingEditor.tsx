import { type FormEvent, useMemo, useState } from "react";
import { Check, Pencil, TriangleAlert, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";
import type { DocumentChange } from "@/lib/document/changes";
import { judge, maxLength, suggestionFor, textAt, type Place } from "@/lib/document/edits";
import type { OpenDocument } from "@/lib/document/open";
import { cn } from "@/lib/utils";
import { hintOf } from "./findingHint";

interface Props {
  doc: OpenDocument;
  place: Place;
  edits: DocumentChange[];
  onSave: (text: string) => void;
}

/** One line to write in, for the marked place only. It is checked again with every letter. */
const FindingEditor = ({ doc, place, edits, onSave }: Props) => {
  const { t, language } = useLanguage();
  const e = t.findings.edit;
  const { blocks } = doc.file;
  const original = blocks[place.block].slice(place.start, place.end);
  const current = textAt(blocks, place, edits);
  const [text, setText] = useState(current);

  const verdict = useMemo(() => judge(doc, place, text, edits), [doc, place, text, edits]);
  const suggestion = useMemo(() => {
    const now = judge(doc, place, current, edits);
    const right = now.state === "wrong" ? suggestionFor(now.finding) : null;
    return right && judge(doc, place, right, edits).state === "right" ? right : null;
  }, [doc, place, current, edits]);

  const isRight = verdict.state === "right";
  const canSave = verdict.state !== "unreadable" && text.trim() !== current;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (canSave) onSave(text);
  };

  return (
    <form onSubmit={submit} className="space-y-3 text-sm" data-testid="finding-editor">
      <label className="block font-semibold">
        {e.label}
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={maxLength(place)}
          lang="bg"
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          aria-describedby="finding-verdict"
          className={cn(
            "mt-2 h-11 w-full rounded-lg border-2 bg-background px-3 text-base font-medium tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            isRight ? "border-primary" : "border-[#d99a1c]",
          )}
        />
      </label>
      <p id="finding-verdict" aria-live="polite" className="flex gap-2 text-muted-foreground">
        {isRight
          ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          : <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#b9770a] dark:text-[#f0b445]" aria-hidden="true" />}
        <span>
          {verdict.state === "right" ? e.right : verdict.state === "unreadable" ? e.unreadable
            : <><span className="font-medium text-foreground">{t.findings.kinds[verdict.finding.kind].label}.</span> {hintOf(verdict.finding, t, language)}</>}
        </span>
      </p>
      {suggestion && text !== suggestion && (
        <button
          type="button"
          onClick={() => setText(suggestion)}
          className="block w-full rounded-lg border border-border px-3 py-2 text-start transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="text-muted-foreground">{e.use}</span> <bdi lang="bg" className="font-semibold text-primary">{suggestion}</bdi>
        </button>
      )}
      <div className="flex gap-2">
        <Button type="submit" variant="emerald" className="flex-1" disabled={!canSave}>{e.save}</Button>
        {current !== original && (
          <Button type="button" variant="outline" onClick={() => onSave(original)}><Undo2 /> {e.undo}</Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{e.limit}</p>
    </form>
  );
};

/** The places the user has written in and that are right now. */
export const EditedPlaces = ({ edits, onOpen }: { edits: DocumentChange[]; onOpen: (edit: DocumentChange) => void }) => {
  const { t } = useLanguage();
  if (!edits.length) return null;
  return (
    <ul className="space-y-2">
      {edits.map((edit) => (
        <li key={edit.id} data-testid="edited">
          <button
            type="button"
            onClick={() => onOpen(edit)}
            className="block w-full rounded-lg border border-primary/40 bg-primary/5 p-3 text-start text-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex items-center gap-2 font-medium"><Check className="h-4 w-4 text-primary" aria-hidden="true" /> {t.findings.edit.done} <Pencil className="ms-auto h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" /></span>
            <bdi lang="bg" dir="ltr" className="mt-1 block break-words tabular-nums">
              <span className="text-muted-foreground line-through">{edit.original}</span> <span className="font-semibold text-primary">{edit.corrected}</span>
            </bdi>
          </button>
        </li>
      ))}
    </ul>
  );
};

export default FindingEditor;
