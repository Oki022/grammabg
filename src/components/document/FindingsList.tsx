import { Pencil, TriangleAlert } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import type { Finding } from "@/lib/document/checks";
import { hintOf } from "./findingHint";

/** Mistakes in numbers, dates and account numbers. They are pointed out, never changed. */
const FindingsList = ({ findings, onShow, canEdit }: { findings: Finding[]; onShow?: (index: number) => void; canEdit?: boolean }) => {
  const { t, language } = useLanguage();
  const f = t.findings;
  if (!findings.length) return null;

  return (
    <section aria-label={f.title}>
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <TriangleAlert className="h-4 w-4 text-[#b9770a] dark:text-[#f0b445]" aria-hidden="true" />
        {f.title}
      </h3>
      <ul className="mt-2 space-y-2">
        {findings.map((finding, index) => {
          const text = f.kinds[finding.kind];
          const body = (
            <>
              <span className="block font-medium">{text.label}</span>
              <span className="mt-0.5 block break-words tabular-nums"><bdi lang="bg">{finding.text}</bdi></span>
              <span className="mt-0.5 block text-muted-foreground">{hintOf(finding, t, language)}</span>
              {canEdit && <span className="mt-2 flex items-center gap-1.5 font-semibold"><Pencil className="h-3.5 w-3.5" aria-hidden="true" /> {f.edit.open}</span>}
            </>
          );
          const look = "block w-full rounded-lg border border-[#e3b75a]/60 bg-[#fff6df] p-3 text-start text-sm text-[#2b2412] [&_.text-muted-foreground]:text-[#6b5a2c] dark:border-[#7a5c1c] dark:bg-[#2d2410] dark:text-[#f6ecd4] dark:[&_.text-muted-foreground]:text-[#c9b581]";
          return (
            <li key={index} data-testid="finding">
              {onShow ? (
                <button type="button" onClick={() => onShow(index)} className={`${look} transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}>{body}</button>
              ) : <div className={look}>{body}</div>}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">{f.note}</p>
    </section>
  );
};

export default FindingsList;
