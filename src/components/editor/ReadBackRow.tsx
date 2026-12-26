import { useLanguage } from "@/i18n/LanguageContext";
import { LANGUAGES, type Language } from "@/i18n/languages";

/** What the Bulgarian text says, in the language of the reader. */
export interface ReadBack {
  language: Language;
  /** Undefined while it is on its way, null when it did not arrive. */
  text?: string | null;
}

/** Stands under the two texts, so that someone who cannot read Bulgarian can check it before sending it. */
const ReadBackRow = ({ readBack }: { readBack: ReadBack }) => {
  const { readBack: words } = useLanguage().t.editor;
  const { language, text } = readBack;

  return (
    <section
      aria-label={words.title}
      data-testid="read-back"
      className="grid gap-2 border-t border-border px-4 py-5 sm:px-6 md:col-span-2 md:grid-cols-2 md:gap-0 md:px-0"
    >
      <div className="md:px-6">
        <h2 className="text-sm font-semibold">{words.title}</h2>
        <p className="mt-1 max-w-md text-pretty text-sm leading-relaxed text-muted-foreground">{words.note}</p>
      </div>
      <div aria-live="polite" className="md:px-6">
        {text === undefined ? (
          <div className="space-y-3 pt-2" aria-hidden="true">
            {[88, 60].map((width) => (
              <div key={width} className="h-3 animate-pulse rounded-full bg-foreground/10" style={{ width: `${width}%` }} />
            ))}
          </div>
        ) : text === null ? (
          <p className="text-sm text-muted-foreground">{words.failed}</p>
        ) : (
          <p
            lang={language}
            dir={LANGUAGES[language].dir}
            className="max-h-[40vh] overflow-y-auto whitespace-pre-wrap break-words text-base leading-7"
          >
            {text}
          </p>
        )}
      </div>
    </section>
  );
};

export default ReadBackRow;
