import { useEffect, useState } from "react";
import { ArrowRight, Check, Copy } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { BASICS, BULGARIAN, LETTER_IDS, LETTERS, letterOfPath, letterText, lettersPath, type LetterId, type LetterTexts } from "@/content/letters";
import { visitAction } from "@/lib/visit";
import { usePageTitle } from "@/hooks/usePageTitle";
import { homePath, type Language } from "@/i18n/languages";
import { useLanguage } from "@/i18n/LanguageContext";
import { saveDraft } from "@/lib/draft";
import NotFound from "./NotFound";

const H1 = "text-balance font-display text-[1.75rem] font-bold leading-[1.12] tracking-tight sm:text-4xl lg:text-5xl";
const H2 = "text-2xl font-bold tracking-tight";

/** The places to fill in have the yellow of everything that the user still has to check. */
const Line = ({ text }: { text: string }) => (
  <>
    {text.split(/(\[[^\]]+\])/).map((part, i) =>
      part.startsWith("[") ? <mark key={i} className="rounded bg-amber-200/70 px-1 text-foreground dark:bg-amber-500/25">{part}</mark> : part,
    )}
  </>
);

/** Bulgarian sentences, each with its meaning under it. */
const Pairs = ({ lines, meanings }: { lines: string[]; meanings: string[] }) => (
  <ul className="space-y-3.5">
    {lines.map((line, i) => (
      <li key={i}>
        <p lang="bg" className="text-pretty text-[1.0625rem] font-medium leading-relaxed"><Line text={line} /></p>
        <p className="text-pretty text-sm leading-relaxed text-muted-foreground">{meanings[i]}</p>
      </li>
    ))}
  </ul>
);

const LetterList = ({ language, texts, ids }: { language: Language; texts: LetterTexts; ids: LetterId[] }) => (
  <ul className="max-w-3xl divide-y divide-border border-y border-border">
    {ids.map((id) => (
      <li key={id}>
        <Link to={lettersPath(language, id)!} className="group flex items-center justify-between gap-4 rounded-sm py-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span>
            <span className="block text-lg font-semibold group-hover:text-primary">{texts.letters[id].heading}</span>
            <span className="mt-1 block text-pretty text-muted-foreground">{texts.letters[id].description}</span>
          </span>
          <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1" />
        </Link>
      </li>
    ))}
  </ul>
);

const AllLetters = ({ language, texts }: { language: Language; texts: LetterTexts }) => {
  usePageTitle(texts.title, texts.description);
  return (
    <div className="page-width pb-20 pt-24 md:pt-28 lg:pt-32">
      <h1 className={H1}>{texts.heading}</h1>
      <p className="mb-10 mt-4 max-w-2xl text-pretty text-lg text-muted-foreground">{texts.intro}</p>
      <LetterList language={language} texts={texts} ids={LETTER_IDS} />
      <section className="mt-16 max-w-3xl">
        <h2 className={H2}>{texts.basics.title}</h2>
        <p className="mb-6 mt-2 text-pretty text-lg text-muted-foreground">{texts.basics.text}</p>
        <Pairs lines={BASICS} meanings={texts.basics.meanings} />
      </section>
    </div>
  );
};

const OneLetter = ({ language, texts, id }: { language: Language; texts: LetterTexts; id: LetterId }) => {
  const letter = texts.letters[id];
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  usePageTitle(letter.title, letter.description);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(letterText(id));
      visitAction("copy");
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t.editor.errors.copy);
    }
  };

  const openInEditor = () => {
    saveDraft(letter.draft);
    window.location.assign(`${homePath(language)}#editor`);
  };

  return (
    <article className="page-width pb-20 pt-24 md:pt-28 lg:pt-32">
      <Link to={lettersPath(language)!} className="text-sm font-medium text-primary hover:underline">{texts.all}</Link>
      <h1 className={`${H1} mt-3`}>{letter.heading}</h1>
      <p className="mt-4 max-w-2xl text-pretty text-lg leading-relaxed text-muted-foreground">{letter.intro}</p>

      <div className="mt-10 grid items-start gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <section aria-labelledby="letter" className="min-w-0 rounded-2xl border border-border bg-card p-5 shadow-card-premium sm:p-8">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-sm">
              <h2 id="letter" className="text-xl font-bold tracking-tight">{texts.letterHeading}</h2>
              <p className="mt-1 text-pretty text-sm text-muted-foreground">{texts.brackets}</p>
            </div>
            <Button variant="outline" onClick={copy}>
              {copied ? <Check className="h-4 w-4 text-primary" /> : <Copy className="h-4 w-4" />}
              <span aria-live="polite">{copied ? texts.copied : texts.copy}</span>
            </Button>
          </div>
          <Pairs lines={BULGARIAN[id].lines} meanings={letter.lines} />
        </section>

        <div className="min-w-0 space-y-10">
          <section>
            <h2 className={H2}>{texts.ownTitle}</h2>
            <p className="mb-5 mt-2 text-pretty text-lg leading-relaxed text-muted-foreground">{texts.ownText}</p>
            <Button variant="emerald" size="lg" onClick={openInEditor}>{texts.ownButton}</Button>
          </section>
          <section>
            <h2 className={H2}>{texts.tips}</h2>
            <ul className="mt-4 list-disc space-y-3 ps-5 text-pretty leading-relaxed text-muted-foreground marker:text-primary">
              {letter.tips.map((tip) => <li key={tip}>{tip}</li>)}
            </ul>
          </section>
          <section>
            <h2 className={`${H2} mb-4`}>{texts.phrases}</h2>
            <Pairs lines={BULGARIAN[id].phrases} meanings={letter.phrases} />
          </section>
        </div>
      </div>

      <section className="mt-16 max-w-3xl">
        <h2 className={H2}>{texts.questions}</h2>
        <dl className="mt-5 space-y-6 text-lg">
          {letter.questions.map(({ q, a }) => (
            <div key={q}><dt className="font-semibold">{q}</dt><dd className="mt-1 text-pretty leading-relaxed text-muted-foreground">{a}</dd></div>
          ))}
        </dl>
      </section>

      <section className="mt-16">
        <h2 className={`${H2} mb-5`}>{texts.more}</h2>
        <LetterList language={language} texts={texts} ids={LETTER_IDS.filter((other) => other !== id)} />
      </section>
    </article>
  );
};

/** Ready Bulgarian letters for people who write in another language: the list and one page for each. */
const Letters = () => {
  const { language } = useLanguage();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const found = letterOfPath(pathname);

  // Another language in the menu opens the same letter in it, or the home page when there is none.
  useEffect(() => {
    if (found && found.language !== language) navigate(lettersPath(language, found.id) ?? homePath(language), { replace: true });
  }, [found, language, navigate]);

  const texts = found && LETTERS[found.language];
  if (!found || !texts) return <NotFound />;
  return (
    <div className="page-glow flex min-h-screen flex-col">
      <Header />
      <main lang={found.language} dir="ltr" className="flex-1">
        {found.id ? <OneLetter key={found.id} language={found.language} texts={texts} id={found.id} /> : <AllLetters language={found.language} texts={texts} />}
      </main>
      <Footer />
    </div>
  );
};

export default Letters;
