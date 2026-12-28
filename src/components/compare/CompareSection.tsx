import { useLanguage } from "@/i18n/LanguageContext";
import { LANGUAGES } from "@/i18n/languages";
import CompareFrame from "./CompareFrame";
import { LetterSheet, OfferSheet } from "./Sheets";

/** What the site does, shown on one sheet: a Bulgarian file is corrected, a letter in another language becomes Bulgarian. */
const CompareSection = ({ onSample }: { onSample?: () => void }) => {
  const { t, language } = useLanguage();
  const { title, facts, cta, drag, before, after, compare, letter } = t.document;
  const { dir, name } = LANGUAGES[language];
  const translated = letter.from.length > 0;

  return (
    <section className="overflow-x-clip border-y border-border bg-card">
      <div className="page-width grid items-center gap-10 py-16 md:grid-cols-[5fr_7fr] md:gap-16 md:py-24">
        <div className="max-w-xl">
          <h2 className="rise text-balance font-display text-3xl font-bold tracking-tight md:text-4xl">{title}</h2>
          <dl className="mt-6 space-y-5">
            {facts.map((fact) => (
              <div key={fact.title} className="rise">
                <dt className="text-lg font-semibold">{fact.title}</dt>
                <dd className="mt-1 text-pretty leading-relaxed text-muted-foreground">{fact.text}</dd>
              </div>
            ))}
          </dl>
          {onSample && (
            <button
              type="button"
              onClick={onSample}
              className="mt-6 font-semibold text-primary underline decoration-primary/40 underline-offset-4 transition-colors hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {cta}
            </button>
          )}
        </div>

        <figure className="w-full max-w-[560px] md:ms-auto">
          <CompareFrame key={language} label={compare} before={translated ? name : before} after={translated ? t.editor.correctedText : after} mirrored={dir === "rtl"}>
            {translated ? <LetterSheet {...letter} language={language} dir={dir} /> : <OfferSheet />}
          </CompareFrame>
          {translated && (
            <div className="sr-only">
              <p lang={language}>{letter.from.join(" ")}</p>
              <p lang="bg">{letter.to.join(" ")}</p>
            </div>
          )}
          <figcaption className="mt-4 text-sm text-muted-foreground">{drag}</figcaption>
        </figure>
      </div>
    </section>
  );
};

export default CompareSection;
