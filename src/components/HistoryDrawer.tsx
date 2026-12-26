import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Clock } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";

interface HistoryDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  history?: any[];
  onSelect?: (item: any) => void;
}

const toneStyles: Record<string, string> = {
  Standard: "bg-secondary text-secondary-foreground border-border",
  Formal: "bg-primary/15 text-primary border-primary/30",
  Friendly: "bg-accent text-accent-foreground border-accent",
  Academic: "bg-muted text-muted-foreground border-border",
};

const HistoryDrawer = ({ open, onOpenChange, history = [], onSelect }: HistoryDrawerProps) => {
  const { t, language } = useLanguage();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="w-full sm:max-w-md bg-background/95 backdrop-blur border-r border-border p-0 flex flex-col"
      >
        <SheetHeader className="border-b border-border px-6 py-5 text-left">
          <SheetTitle className="text-xl font-bold tracking-tight">{t.history.title}</SheetTitle>
          <p className="text-sm text-muted-foreground">{t.history.subtitle}</p>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
          {history.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground pt-10">{t.history.empty}</p>
          ) : (
            history.map((item, idx) => {
              const date = new Date(item.created_at);
              const formattedDate = isNaN(date.getTime())
                ? ""
                : date.toLocaleString(language === "bg" ? "bg-BG" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
              const toneName = t.tones[String(item.tone ?? "standard").toLowerCase() as keyof typeof t.tones] ?? t.tones.standard;

              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    onSelect?.(item);
                    onOpenChange(false);
                  }}
                  className="group w-full text-left rounded-xl border border-border bg-card/60 hover:bg-secondary/60 hover:border-primary/40 p-4 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      {formattedDate}
                    </div>
                    <Badge
                      variant="outline"
                      className={`text-xs font-medium ${toneStyles[item.tone || "Standard"]}`}
                    >
                      {toneName}
                    </Badge>
                  </div>
                  <p className="text-sm text-foreground/85 line-clamp-2 leading-relaxed group-hover:text-foreground transition-colors">
                    {item.original_text}
                  </p>
                </button>
              );
            })
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default HistoryDrawer;
