import { ArrowRight, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";
import SamplePage from "./SamplePage";

interface Props {
  isOpening: boolean;
  reading: { page: number; total: number } | null;
  onChoose: () => void;
  onSample: () => void;
}

/** What the document tab shows before there is a document: where to put a file and what comes out. */
const DropZone = ({ isOpening, reading, onChoose, onSample }: Props) => {
  const { t } = useLanguage();
  const d = t.doc;
  return (
    <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div className="p-3 sm:p-5">
        <div className="grid h-full min-h-[270px] place-items-center rounded-xl border-2 border-dashed border-border px-4 py-8 text-center">
          <div className="max-w-sm">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-accent text-accent-foreground">
              {isOpening ? <Loader2 className="h-6 w-6 animate-spin" /> : <Upload className="h-6 w-6" />}
            </span>
            <h2 aria-live="polite" className="mt-4 text-balance text-xl font-semibold">{reading ? d.readingPage.replace("{n}", String(reading.page)).replace("{total}", String(reading.total)) : isOpening ? t.editor.reading : d.dropTitle}</h2>
            <p className="mt-1.5 text-muted-foreground max-md:hidden">{d.dropDesc}</p>
            <Button variant="emerald" size="lg" className="mt-5 px-6 text-[15px]" onClick={onChoose} disabled={isOpening}>{d.choose}</Button>
            <p className="mt-5 text-pretty text-sm text-muted-foreground">{d.private}</p>
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={onSample}
        disabled={isOpening}
        className="group flex min-w-0 flex-col items-center justify-center gap-5 overflow-hidden border-t border-border bg-muted/60 px-6 py-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-14 md:border-s md:border-t-0"
      >
        <SamplePage />
        <span className="inline-flex items-center gap-2 text-[15px] font-semibold text-primary">
          {d.sample} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1 rtl:-scale-x-100 rtl:group-hover:-translate-x-1" aria-hidden="true" />
        </span>
      </button>
    </div>
  );
};

export default DropZone;
