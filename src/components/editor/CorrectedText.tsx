import { useState } from "react";
import ChangeCard from "@/components/editor/ChangeCard";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { Change, Part } from "@/lib/textDiff";

interface Props {
  parts: Part[];
  reverted: ReadonlySet<number>;
  onActiveChange: (id: number | null) => void;
  onToggle: (id: number) => void;
  onKeep: (change: Change) => void;
}

/** The corrected text. Every change is marked and explains itself when clicked. */
const CorrectedText = ({ parts, reverted, onActiveChange, onToggle, onKeep }: Props) => {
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
                onToggle={() => { onToggle(change.id); setOpen(change.id, false); }}
                onKeep={() => { onKeep(change); setOpen(change.id, false); }}
              />
            </PopoverContent>
          </Popover>
        );
      })}
    </>
  );
};

export default CorrectedText;
