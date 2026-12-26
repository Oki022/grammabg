import { useState } from "react";
import { ArrowRight, Undo2, Check } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLanguage } from "@/i18n/LanguageContext";
import { cn } from "@/lib/utils";
import type { Change, Part } from "@/lib/textDiff";

interface Props {
  parts: Part[];
  reverted: ReadonlySet<number>;
  onActiveChange: (id: number | null) => void;
  /** Missing when a change cannot be undone here, as in an uploaded Word file. */
  onToggle?: (id: number) => void;
}

/** The corrected text. Every change is marked and explains itself when clicked. */
const CorrectedText = ({ parts, reverted, onActiveChange, onToggle }: Props) => {
  const [openId, setOpenId] = useState<number | null>(null);

  const setOpen = (id: number, open: boolean) => {
    setOpenId(open ? id : null);
    onActiveChange(open ? id : null);
  };

  return (
    <>
      {parts.map(({ text, change }, index) => {
        if (!change) return <span key={index}>{text}</span>;
        const isReverted = reverted.has(change.id);
        return (
          <Popover key={index} open={openId === change.id} onOpenChange={(open) => setOpen(change.id, open)}>
            <PopoverTrigger asChild>
              <span
                role="button"
                tabIndex={0}
                data-change={change.kind}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" && e.key !== " ") return;
                  e.preventDefault();
                  setOpen(change.id, openId !== change.id);
                }}
                onMouseEnter={() => onActiveChange(change.id)}
                onMouseLeave={() => openId === null && onActiveChange(null)}
                style={{ animationDelay: `${Math.min(change.id, 14) * 70}ms` }}
                className={cn("change-mark", isReverted && "change-mark-off", openId === change.id && "change-mark-open")}
              >
                {isReverted ? change.original || "·" : text}
              </span>
            </PopoverTrigger>
            <PopoverContent align="start" sideOffset={8} collisionPadding={16} className="w-72 rounded-xl p-4">
              <ChangeCard
                change={change}
                isReverted={isReverted}
                onToggle={onToggle && (() => { onToggle(change.id); setOpen(change.id, false); })}
              />
            </PopoverContent>
          </Popover>
        );
      })}
    </>
  );
};

const ChangeCard = ({ change, isReverted, onToggle }: { change: Change; isReverted: boolean; onToggle?: () => void }) => {
  const { t } = useLanguage();
  const kind = t.editor.kinds[change.kind];
  return (
    <div className="space-y-3 text-sm">
      <div>
        <p className="font-semibold">{kind.label}</p>
        <p className="mt-0.5 text-muted-foreground">{kind.rule}</p>
      </div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base">
        {change.original && (
          <>
            <span className="text-destructive line-through decoration-destructive/60">{change.original}</span>
            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          </>
        )}
        <span className="font-semibold text-primary">{change.corrected}</span>
      </p>
      {onToggle && (
        <button
          type="button"
          onClick={onToggle}
          className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-border text-sm font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {isReverted ? <Check className="h-4 w-4" /> : <Undo2 className="h-4 w-4" />}
          {isReverted ? t.editor.reapply : t.editor.revert}
        </button>
      )}
    </div>
  );
};

export default CorrectedText;
