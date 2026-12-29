import { useRef, useState } from "react";
import { ChevronDown, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { LANGUAGES } from "@/i18n/languages";
import { useLanguage } from "@/i18n/LanguageContext";
import { describeItem, type HistoryItem } from "@/lib/history";

const SHORT = 3;

interface Props {
  items: HistoryItem[];
  hasOlder: boolean;
  onOpen: (item: HistoryItem) => void;
  onOlder: () => Promise<void>;
  onDelete: (item: HistoryItem) => Promise<void>;
  onDeleteAll: () => Promise<void>;
}

/** The latest three. The rest opens downwards in a box of its own height, so that the account below stays near. */
const RecentTexts = ({ items, hasOlder, onOpen, onOlder, onDelete, onDeleteAll }: Props) => {
  const { t, language } = useLanguage();
  const p = t.profile;
  const [isOpen, setIsOpen] = useState(false);
  /** The id of the text that is about to be deleted, or "all". */
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const isLong = items.length > SHORT;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch {
      toast.error(t.errors.generic);
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };
  // The pressed button disappears, so the keyboard goes back to the list.
  const remove = (action: () => Promise<void>) => run(async () => { await action(); list.current?.focus(); });

  const question = (text: string, action: () => Promise<void>) => (
    <div role="group" aria-label={text} className="flex flex-1 flex-wrap items-center justify-between gap-2 py-1.5">
      <span className="font-medium">{text}</span>
      <span className="flex gap-2">
        <Button variant="outline" size="sm" autoFocus disabled={busy} onClick={() => setAsking(null)}>{p.back}</Button>
        <Button variant="destructive" size="sm" disabled={busy} onClick={() => remove(action)}>{t.history.confirmClear}</Button>
      </span>
    </div>
  );

  return (
    <>
      <ul
        ref={list}
        id="recent-texts"
        tabIndex={-1}
        aria-label={p.recent}
        className={isOpen && isLong ? "max-h-[26rem] overflow-y-auto overscroll-contain rounded-xl border border-border bg-card p-2 focus:outline-none" : "-mx-3 focus:outline-none"}
      >
        {items.slice(0, isOpen ? undefined : SHORT).map((item) => {
          const { Icon, label } = describeItem(item, t);
          const name = item.title ?? item.corrected;
          if (asking === item.id) {
            return <li key={item.id} className="flex min-h-[3.25rem] items-center rounded-lg bg-destructive/10 px-3">{question(p.deleteText, () => onDelete(item))}</li>;
          }
          return (
            <li key={item.id} className="flex items-center rounded-lg transition-colors hover:bg-secondary">
              <button
                type="button"
                onClick={() => onOpen(item)}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-3 text-start text-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span dir="auto" className="min-w-0 flex-1 truncate">{name}</span>
                <span className="shrink-0 text-sm font-medium">{label}</span>
                <span className="hidden shrink-0 text-sm text-muted-foreground sm:inline">
                  {new Date(item.createdAt).toLocaleDateString(LANGUAGES[language].locale, { day: "numeric", month: "short" })}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setAsking(item.id)}
                aria-label={`${p.deleteOne}: ${name.slice(0, 60)}`}
                title={p.deleteOne}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring dark:hover:text-[#ff8f86]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          );
        })}
        {isOpen && hasOlder && (
          <li className="p-2 text-center"><Button variant="ghost" disabled={busy} onClick={() => run(onOlder)}>{p.older}</Button></li>
        )}
      </ul>

      {isLong && (
        <div className="mt-3 flex min-h-[2.75rem] flex-wrap items-center justify-between gap-3">
          {asking === "all" ? question(p.deleteTexts, onDeleteAll) : (
            <>
              <Button variant="outline" aria-expanded={isOpen} aria-controls="recent-texts" onClick={() => { setIsOpen(!isOpen); setAsking(null); }}>
                {isOpen ? p.showLess : p.seeAll}
                <ChevronDown className={`ms-1 h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden="true" />
              </Button>
              {isOpen && <Button variant="ghost" className="text-muted-foreground" onClick={() => setAsking("all")}>{t.history.clear}</Button>}
            </>
          )}
        </div>
      )}
    </>
  );
};

export default RecentTexts;
