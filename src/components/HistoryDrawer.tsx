import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/useAuth";
import { LANGUAGES } from "@/i18n/languages";
import { useLanguage } from "@/i18n/LanguageContext";
import { clearHistory, describeItem, isHistoryOn, loadHistory, setHistoryOn, type HistoryItem } from "@/lib/history";
import { diffTexts, type ChangeKind } from "@/lib/textDiff";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (item: HistoryItem) => void;
}

/** Below this the list of frequent mistakes would say more about chance than about the writer. */
const ENOUGH_MISTAKES = 5;

const countMistakes = (items: HistoryItem[]) => {
  const counts = new Map<ChangeKind, number>();
  for (const { kind, original, corrected } of items) {
    if (kind === "letter") continue;
    const { changes, rewritten } = diffTexts(original, corrected);
    if (!rewritten) for (const { kind } of changes) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
};

const HistoryDrawer = ({ open, onOpenChange, onSelect }: Props) => {
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const h = t.history;
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [isOn, setIsOn] = useState(isHistoryOn);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirming(false);
    let stale = false;
    loadHistory(user?.id).then((loaded) => { if (!stale) setItems(loaded); });
    return () => { stale = true; };
  }, [open, user?.id]);

  const mistakes = useMemo(() => (open ? countMistakes(items) : []), [open, items]);
  const total = mistakes.reduce((sum, [, count]) => sum + count, 0);

  const clear = async () => {
    if (!confirming) { setConfirming(true); return; }
    try {
      await clearHistory(user?.id);
      setItems([]);
    } catch {
      toast.error(t.errors.generic);
    }
    setConfirming(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 border-border bg-background p-0 sm:max-w-md">
        <SheetHeader className="space-y-1 border-b border-border px-5 py-5 text-start">
          <SheetTitle className="text-xl font-bold tracking-tight">{h.title}</SheetTitle>
          <SheetDescription>{user ? h.inAccount : h.onDevice}</SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {total >= ENOUGH_MISTAKES && (
            <section aria-label={h.frequent}>
              <h3 className="text-sm font-semibold">{h.frequent}</h3>
              <ul className="mt-3 space-y-3">
                {mistakes.slice(0, 3).map(([kind, count]) => (
                  <li key={kind} className="text-sm">
                    <p className="flex justify-between gap-3 font-medium"><span>{t.editor.kinds[kind].label}</span><span className="tabular-nums">{count}</span></p>
                    <div className="mt-1 h-1.5 rounded-full bg-foreground/10">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${(count / mistakes[0][1]) * 100}%` }} />
                    </div>
                    <p className="mt-1 text-muted-foreground">{t.editor.kinds[kind].rule}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {items.length === 0 ? (
            <p className="pt-6 text-center text-sm text-muted-foreground">{h.empty}</p>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => {
                const { Icon, label } = describeItem(item, t);
                return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => { onSelect(item); onOpenChange(false); }}
                    className="w-full rounded-xl border border-border bg-card p-4 text-start text-sm transition-colors hover:border-primary/50 hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="flex shrink-0 items-center gap-1 font-medium text-foreground"><Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}</span>
                      {new Date(item.createdAt).toLocaleString(LANGUAGES[language].locale, { dateStyle: "medium", timeStyle: "short" })}
                    </span>
                    {item.title && <span dir="auto" className="mt-1.5 block truncate font-medium">{item.title}</span>}
                    <span lang="bg" dir="ltr" className="mt-1.5 line-clamp-2 leading-relaxed">{item.corrected}</span>
                  </button>
                </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-4">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm">
            <Switch checked={isOn} onCheckedChange={(on) => { setIsOn(on); setHistoryOn(on); }} /> {h.keep}
          </label>
          {items.length > 0 && (
            <Button variant="ghost" size="sm" className={confirming ? "text-destructive hover:text-destructive" : undefined} onClick={clear}>
              {confirming ? h.confirmClear : h.clear}
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default HistoryDrawer;
