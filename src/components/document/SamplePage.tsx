import { Check, TriangleAlert } from "lucide-react";
import { HouseLogo, Signature } from "@/components/SampleDrawings";
import { useLanguage } from "@/i18n/LanguageContext";
import { cn } from "@/lib/utils";

/** A line of text that nobody has to read. */
const Line = ({ className }: { className: string }) => <span className={cn("block h-2 rounded-full bg-[#dfe6e2]", className)} />;

/** Says in the visitor's language what happened at this place of the page. */
const Note = ({ kind, delay, children }: { kind: "fixed" | "check"; delay: number; children: React.ReactNode }) => {
  const Icon = kind === "fixed" ? Check : TriangleAlert;
  return (
    <span
      dir="auto"
      style={{ animationDelay: `${delay}ms` }}
      className={cn(
        "note-in inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-semibold leading-tight shadow-[0_4px_14px_-4px_rgb(10_40_25/0.35)]",
        kind === "fixed" ? "bg-[#127a49] text-white" : "bg-[#ffd98a] text-[#4a3200]",
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} aria-hidden="true" />
      {children}
    </span>
  );
};

/** What comes out of a document, on one small page: a corrected word, a wrong total and a signature that stayed. */
const SamplePage = () => {
  const { t } = useLanguage();
  const { fixed, total, layout } = t.doc.notes;
  return (
    <span dir="ltr" className="block w-full max-w-[400px] rounded-lg bg-white px-5 py-5 text-[15px] leading-tight text-[#17231d] shadow-[0_1px_2px_rgb(10_40_25/0.12),0_18px_44px_-22px_rgb(10_40_25/0.45)] transition-transform duration-300 group-hover:-translate-y-1 motion-reduce:transition-none sm:px-7">
      <span className="flex items-center justify-between">
        <HouseLogo className="h-7 w-9" />
        <span lang="bg" className="font-bold">Оферта № 24</span>
      </span>
      <span className="mt-5 flex items-center justify-between gap-2">
        <span lang="bg" className="whitespace-nowrap">
          <s className="mr-1.5 text-[#b3261e] decoration-2">Срока</s>
          <span className="rounded bg-[#cdf3df] px-1 py-0.5 font-medium text-[#0a5f38]">Срокът</span>
        </span>
        <span className="-mr-7 sm:-mr-12"><Note kind="fixed" delay={350}>{fixed}</Note></span>
      </span>
      <Line className="mt-3.5 w-full" />
      <Line className="mt-2 w-4/5" />
      <span className="mt-4 block border-y border-[#dfe6e2]">
        <span className="flex items-center justify-between py-2"><Line className="w-24" /><span className="tabular-nums">480 €</span></span>
        <span className="flex items-center justify-between border-t border-[#dfe6e2] py-2"><Line className="w-32" /><span className="tabular-nums">215 €</span></span>
        <span className="flex items-center justify-between gap-2 border-t border-[#dfe6e2] py-1.5">
          <span className="-ml-7 sm:-ml-12"><Note kind="check" delay={800}>{total}</Note></span>
          <span className="rounded bg-[#ffe9bd] px-1 py-0.5 font-bold tabular-nums">705 €</span>
        </span>
      </span>
      <span className="mt-4 flex items-center justify-between gap-2">
        <Signature className="h-8 w-24" />
        <span className="-mr-7 sm:-mr-12"><Note kind="fixed" delay={1250}>{layout}</Note></span>
      </span>
    </span>
  );
};

export default SamplePage;
