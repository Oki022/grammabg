import { ArrowRight, Loader2, Upload } from "lucide-react";
import sample from "@/assets/sample/preview.webp";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";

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
        className="group relative flex min-w-0 flex-col overflow-hidden border-t border-border bg-[#e9eeeb] text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring dark:bg-[#0c1511] md:border-s md:border-t-0"
      >
        <span className="relative block h-[230px] overflow-hidden px-4 pt-4 sm:px-8 sm:pt-6 md:h-[clamp(270px,38vh,400px)]">
          <img src={sample} alt={d.sampleAlt} width={1240} height={1010} className="w-full rounded-t-md shadow-[0_10px_30px_-14px_rgb(10_40_25/0.4)] transition-transform duration-300 group-hover:-translate-y-1 motion-reduce:transition-none" />
        </span>
        <span className="relative flex items-center justify-between gap-3 border-t border-border bg-card px-4 py-3.5 text-[15px] font-semibold text-primary sm:px-6">
          {d.sample} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1 rtl:-scale-x-100 rtl:group-hover:-translate-x-1" aria-hidden="true" />
        </span>
      </button>
    </div>
  );
};

export default DropZone;
