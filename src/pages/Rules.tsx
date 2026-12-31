import { ArrowRight, Check, X } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import Practice from "@/components/rules/Practice";
import { Button } from "@/components/ui/button";
import { relatedTo, RULES, RULES_TEXT as text, rulePath, type Rule } from "@/content/rules";
import { usePageTitle } from "@/hooks/usePageTitle";
import { diffTexts, type Part } from "@/lib/textDiff";
import NotFound from "./NotFound";

const WRONG = "text-destructive line-through decoration-2 dark:text-[#ff8f86]";
const RIGHT = "rounded bg-[hsl(152_62%_86%)] px-1.5 font-semibold text-accent-foreground dark:bg-[hsl(152_55%_22%)]";
const H1 = "text-balance font-display text-[1.75rem] font-bold leading-[1.12] tracking-tight sm:text-4xl lg:text-5xl";
const H2 = "text-2xl font-bold tracking-tight";

/** A sentence in which only the word that changes is marked. */
const Sentence = ({ parts, mark }: { parts: Part[]; mark: string }) => (
  <>{parts.map(({ text: words, change }, i) => (change ? <span key={i} className={mark}>{words}</span> : words))}</>
);

const RuleList = ({ rules }: { rules: Rule[] }) => (
  <ul className="divide-y divide-border border-y border-border">
    {rules.map(({ slug, question, wrong, right }) => (
      <li key={slug}>
        <Link to={rulePath(slug)} className="group flex items-center justify-between gap-4 rounded-sm py-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span>
            <span className="block text-lg font-semibold group-hover:text-primary">{question}</span>
            <span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1"><s className={WRONG}>{wrong}</s><span className={RIGHT}>{right}</span></span>
          </span>
          <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1" />
        </Link>
      </li>
    ))}
  </ul>
);

const AllRules = () => {
  usePageTitle(text.title, text.description);
  return (
    <div className="page-width pb-20 pt-24 md:pt-28 lg:pt-32">
      <h1 className={H1}>{text.heading}</h1>
      <p className="mb-10 mt-4 text-lg text-muted-foreground">{text.intro}</p>
      <div className="grid items-start gap-x-14 gap-y-14 lg:grid-cols-2">
        {text.groups.map((group) => (
          <section key={group.id}>
            <h2 className={H2}>{group.title}</h2>
            <p className="mb-5 mt-2 text-pretty text-muted-foreground">{group.text}</p>
            <RuleList rules={RULES.filter((rule) => rule.group === group.id)} />
          </section>
        ))}
      </div>
    </div>
  );
};

const OneRule = ({ rule }: { rule: Rule }) => {
  usePageTitle(rule.title, rule.description);
  return (
    <article className="page-width pb-20 pt-24 md:pt-28 lg:pt-32">
      <Link to={rulePath()} className="text-sm font-medium text-primary hover:underline">{text.all}</Link>
      <h1 className={`${H1} mt-3`}>{rule.question}</h1>
      <div className="mt-8 grid items-start gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="min-w-0 space-y-10">
          <section>
            <dl className="flex flex-wrap gap-x-10 gap-y-4 text-2xl sm:text-3xl">
              <div>
                <dt className="mb-1 flex items-center gap-1.5 text-sm font-medium text-muted-foreground"><Check className="h-4 w-4 text-primary" />{text.right}</dt>
                <dd><span className={RIGHT}>{rule.right}</span></dd>
              </div>
              <div>
                <dt className="mb-1 flex items-center gap-1.5 text-sm font-medium text-muted-foreground"><X className="h-4 w-4 text-destructive" />{text.wrong}</dt>
                <dd><s className={WRONG}>{rule.wrong}</s></dd>
              </div>
            </dl>
            <p className="mt-6 text-pretty text-xl font-medium leading-relaxed">{rule.answer}</p>
          </section>

          <section>
            <h2 className={H2}>{text.why}</h2>
            {rule.why.map((line) => <p key={line} className="mt-3 text-pretty text-lg leading-relaxed text-muted-foreground">{line}</p>)}
          </section>

          <section>
            <h2 className={H2}>{text.check}</h2>
            <p className="mt-3 text-pretty text-lg leading-relaxed text-muted-foreground">{rule.check.text}</p>
            {rule.check.examples.map((line) => <p key={line} className="mt-2 text-lg font-medium">{line}</p>)}
          </section>

          <section>
            <h2 className={H2}>{text.examples}</h2>
            <ul className="mt-4 space-y-4 text-lg">
              {rule.examples.map(({ original, corrected }) => {
                const diff = diffTexts(original, corrected);
                return (
                  <li key={original}>
                    <s className="block text-muted-foreground no-underline"><Sentence parts={diff.original} mark={WRONG} /></s>
                    <span className="mt-1 block"><Sentence parts={diff.corrected} mark={RIGHT} /></span>
                  </li>
                );
              })}
            </ul>
          </section>

          <section>
            <h2 className={H2}>{text.exceptions}</h2>
            <ul className="mt-4 space-y-5 text-lg">
              {rule.exceptions.map(({ text: line, example }) => (
                <li key={line}><p className="text-pretty text-muted-foreground">{line}</p><p className="mt-1 font-medium">{example}</p></li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className={H2}>{text.questions}</h2>
            <dl className="mt-4 space-y-5 text-lg">
              {rule.questions.map(({ q, a }) => (
                <div key={q}><dt className="font-medium">{q}</dt><dd className="mt-1 text-pretty text-muted-foreground">{a}</dd></div>
              ))}
            </dl>
          </section>

          <p className="text-sm text-muted-foreground">
            {text.source}: <a href={rule.source.url} target="_blank" rel="noopener" className="underline underline-offset-2 hover:text-foreground">{rule.source.text}</a>
          </p>
        </div>

        <aside className="min-w-0 space-y-6 lg:sticky lg:top-24">
          <Practice key={rule.slug} rule={rule} />
          <div className="px-1">
            <p className="text-lg font-semibold">{text.tryTitle}</p>
            <p className="mb-4 mt-1 text-muted-foreground">{text.tryText}</p>
            <Button asChild variant="emerald" size="lg"><a href="/#editor">{text.tryButton}</a></Button>
          </div>
        </aside>
      </div>

      <section className="mt-16 max-w-3xl">
        <h2 className={`${H2} mb-5`}>{text.more}</h2>
        <RuleList rules={relatedTo(rule)} />
      </section>
    </article>
  );
};

/** The rules of Bulgarian spelling: the list and one page for each. */
const Rules = () => {
  const { slug } = useParams();
  const rule = RULES.find((known) => known.slug === slug);
  if (slug && !rule) return <NotFound />;
  return (
    <div className="page-glow flex min-h-screen flex-col">
      <Header />
      <main lang="bg" dir="ltr" className="flex-1">{rule ? <OneRule rule={rule} /> : <AllRules />}</main>
      <Footer />
    </div>
  );
};

export default Rules;
