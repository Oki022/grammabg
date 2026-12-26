import { ArrowRight, BookmarkCheck, Check, Undo2 } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import type { Change, ChangeKind } from "@/lib/textDiff";

const WORD_KINDS: ChangeKind[] = ["spelling", "letters", "case", "ending", "word"];

interface Props {
  change: Change;
  isReverted: boolean;
  onToggle: () => void;
  /** Remembers the user's word, so that it is never corrected again. */
  onKeep?: () => void;
}

/** What was changed, why, and the way back. */
const ChangeCard = ({ change, isReverted, onToggle, onKeep }: Props) => {
  const { t } = useLanguage();
  const kind = t.editor.kinds[change.kind];
  const canKeep = onKeep && WORD_KINDS.includes(change.kind) && !/\s/.test(change.original);

  return (
    <div className="space-y-3 text-sm">
      <div>
        <p className="font-semibold">{kind.label}</p>
        <p className="mt-0.5 text-muted-foreground">{kind.rule}</p>
      </div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base" lang="bg" dir="ltr">
        {change.original && (
          <>
            <span className="text-destructive line-through decoration-destructive/60 dark:text-[#ff8f86]">{change.original}</span>
            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          </>
        )}
        <span className="font-semibold text-primary">{change.corrected}</span>
      </p>
      <div className="space-y-1">
        <button
          type="button"
          onClick={onToggle}
          className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-border font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {isReverted ? <Check className="h-4 w-4" /> : <Undo2 className="h-4 w-4" />}
          {isReverted ? t.editor.reapply : t.editor.revert}
        </button>
        {canKeep && (
          <button
            type="button"
            onClick={onKeep}
            className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BookmarkCheck className="h-4 w-4" /> {t.editor.keepWord}
          </button>
        )}
      </div>
    </div>
  );
};

export default ChangeCard;
