import { Fragment, useEffect, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { usePageTitle } from "@/hooks/usePageTitle";
import { ADMIN_TEXTS } from "@/i18n/admin";
import { isLanguage, LANGUAGES, languageOfHome } from "@/i18n/languages";
import { useLanguage } from "@/i18n/LanguageContext";
import { cn } from "@/lib/utils";
import {
  columnOf, columnsOf, dayOf, loadReport, lookOf, sourceName, TIME_ZONE, tookResult, worked,
  type Account, type Look, type Report, type Visit,
} from "@/lib/visitReport";
import NotFound from "./NotFound";

const RANGES = [{ days: 1, name: "today" }, { days: 7, name: "week" }, { days: 30, name: "month" }] as const;
const LOOKS: Look[] = ["good", "plain", "bad"];
/** More dots than this do not fit on top of each other. A number says how many there are. */
const MAX_DOTS = 8;
const REFRESH_MS = 60_000;
/** The height of a dot with its gap. */
const DOT_PX = 17;

const useAdminTexts = () => {
  const { language, t } = useLanguage();
  const a = ADMIN_TEXTS[language];
  const { locale } = LANGUAGES[language];
  const format = (options: Intl.DateTimeFormatOptions) => (date: string | number) => new Intl.DateTimeFormat(locale, { timeZone: TIME_ZONE, ...options }).format(new Date(date));
  return {
    a, t, locale,
    time: format({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
    day: format({ weekday: "long", day: "numeric", month: "long" }),
    shortDay: format({ day: "numeric", month: "short" }),
    fullDay: format({ day: "numeric", month: "long", year: "numeric" }),
  };
};

/** Who came, when, and whether they got what they came for. */
const Visits = () => {
  const { user, loading } = useAuth();
  const { a, t, day, shortDay } = useAdminTexts();
  const [days, setDays] = useState(7);
  const [loaded, setLoaded] = useState<{ days: number; report: Report | "refused" | "failed" } | null>(null);
  const [asked, setAsked] = useState(0);
  /** The column that was pressed. */
  const [column, setColumn] = useState<string | null>(null);
  usePageTitle(`${a.title} | GrammaBG`);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let left = false;
    const load = () => loadReport(days).catch(() => "failed" as const).then((report) => {
      // A list that is already there stays when only its renewal failed.
      if (!left) setLoaded((known) => (report === "failed" && known?.days === days && typeof known.report === "object" ? known : { days, report }));
    });
    load();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") load(); }, REFRESH_MS);
    return () => { left = true; window.clearInterval(timer); };
  }, [userId, days, asked]);

  if (!loading && !user) return <NotFound />;
  if (!loaded) return <div className="page-glow min-h-screen" />;
  if (loaded.report === "refused") return <NotFound />;

  const { report } = loaded;
  const choose = (next: number) => { setDays(next); setColumn(null); };

  return (
    <div className="page-glow flex min-h-screen flex-col">
      <Header />
      <main className="page-width flex-1 pb-20 pt-24 lg:pt-32">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">{a.title}</h1>
          <div role="group" aria-label={a.range} className="flex rounded-xl bg-secondary p-1">
            {RANGES.map((range) => (
              <button
                key={range.days}
                type="button"
                aria-pressed={range.days === days}
                onClick={() => choose(range.days)}
                className={cn(
                  "rounded-lg px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  range.days === days ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {a[range.name]}
              </button>
            ))}
          </div>
        </div>

        {report === "failed" ? (
          <div className="rounded-2xl border border-border bg-card p-8">
            <p className="text-lg font-semibold">{a.failedToLoad}</p>
            <Button variant="outline" className="mt-4" onClick={() => setAsked((n) => n + 1)}>{a.retry}</Button>
          </div>
        ) : (
          <>
            <Overview visits={report.visits} days={loaded.days} column={column} onColumn={setColumn} />
            {column !== null && (
              <div className="mt-10 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-2xl font-bold tracking-tight">{loaded.days === 1 ? `${column}:00` : shortDay(column)}</h2>
                <Button variant="outline" onClick={() => setColumn(null)}>{a.showAll}</Button>
              </div>
            )}
            {byDay(report.visits.filter((visit) => column === null || columnOf(visit, loaded.days) === column)).map(([date, visits]) => (
              <section key={date} className={column === null ? "mt-10" : "mt-4"}>
                {column === null && <h2 className="mb-4 text-xl font-bold tracking-tight first-letter:uppercase">{date === dayOf(Date.now()) ? a.today : day(date)}</h2>}
                <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-5 sm:px-8">
                  {visits.map((visit) => <Story key={visit.id} visit={visit} />)}
                </ul>
              </section>
            ))}
            <Accounts accounts={report.accounts} />
            <p className="mt-10 max-w-3xl text-pretty text-sm text-muted-foreground">{a.note} <a href="/privacy" className="underline">{t.footer.legal.privacy.label}</a></p>
          </>
        )}
      </main>
    </div>
  );
};

const byDay = (visits: Visit[]) => {
  const groups = new Map<string, Visit[]>();
  for (const visit of visits) {
    const date = dayOf(visit.started_at);
    groups.set(date, [...(groups.get(date) ?? []), visit]);
  }
  return [...groups];
};

/** The form says the same as the color: a full circle, an empty one, a square. */
const Dot = ({ look, className }: { look: Look; className?: string }) => (
  <span
    aria-hidden="true"
    className={cn("block aspect-square w-3.5 shrink-0", look === "good" ? "rounded-full bg-primary" : look === "plain" ? "rounded-full border-2 border-muted-foreground/60 bg-card" : "rounded-[3px] bg-destructive", className)}
  />
);

const Overview = ({ visits, days, column, onColumn }: { visits: Visit[]; days: number; column: string | null; onColumn: (column: string | null) => void }) => {
  const { a, shortDay } = useAdminTexts();
  const columns = columnsOf(days);
  const inColumn = new Map<string, Visit[]>(columns.map((key) => [key, []]));
  for (const visit of visits) inColumn.get(columnOf(visit, days))?.push(visit);
  const tallest = Math.min(MAX_DOTS + 1, Math.max(5, ...[...inColumn.values()].map((here) => here.length)));
  const nameOf = (key: string) => (days === 1 ? `${key}:00` : shortDay(key));
  /** Not every column has room for its name on a phone. */
  const isNamed = (i: number) => (days === 1 ? i % 6 === 0 : days === 7 ? true : (columns.length - 1 - i) % 7 === 0);

  const sources = new Map<string, number>();
  for (const { source } of visits) {
    const name = source ? sourceName(source) : a.direct;
    sources.set(name, (sources.get(name) ?? 0) + 1);
  }
  const topSources = [...sources].sort((x, y) => y[1] - x[1]).slice(0, 5);

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-card-premium sm:p-8">
      <div className="grid gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <dl className="flex flex-wrap items-end gap-x-5 gap-y-4 sm:gap-x-8">
            {[
              [a.visits, visits.length],
              [a.used, visits.filter((visit) => lookOf(visit) === "good").length],
              [a.took, visits.filter(tookResult).length],
            ].map(([label, n], i) => (
              <Fragment key={label}>
                {i > 0 && <ChevronRight className="mb-2 h-5 w-5 text-muted-foreground rtl:rotate-180 max-sm:hidden" aria-hidden="true" />}
                <div>
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className={cn("font-display font-bold tabular-nums leading-tight", i === 0 ? "text-5xl" : "text-3xl")}>{n}</dd>
                </div>
              </Fragment>
            ))}
          </dl>

          <div className="relative mt-8">
            {/* Time runs from left to right in every language. */}
            <div dir="ltr" className="flex items-stretch border-b border-border" style={{ height: tallest * DOT_PX + 12 }}>
              {columns.map((key) => {
                const here = inColumn.get(key)!;
                const dots = LOOKS.flatMap((look) => here.filter((visit) => lookOf(visit) === look));
                const isChosen = key === column;
                if (!here.length) return <div key={key} className="flex-1" />;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={isChosen}
                    aria-label={`${nameOf(key)}, ${a.visits}: ${here.length}`}
                    onClick={() => onColumn(isChosen ? null : key)}
                    className={cn(
                      "group relative flex min-w-0 flex-1 flex-col-reverse items-center gap-[3px] rounded-t-md pb-1.5 transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isChosen && "bg-accent hover:bg-accent",
                    )}
                  >
                    {dots.slice(0, MAX_DOTS).map((visit) => <Dot key={visit.id} look={lookOf(visit)} className="max-w-[80%]" />)}
                    {here.length > MAX_DOTS && <span className="text-xs font-semibold tabular-nums">{here.length}</span>}
                    <span className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs font-medium text-background group-hover:block group-focus-visible:block">
                      {nameOf(key)}: {here.length}
                    </span>
                  </button>
                );
              })}
            </div>
            <div dir="ltr" aria-hidden="true" className="flex pt-1.5 text-xs tabular-nums text-muted-foreground">
              {columns.map((key, i) => (
                <span key={key} className="flex h-4 min-w-0 flex-1 justify-center"><span className="whitespace-nowrap">{isNamed(i) && nameOf(key)}</span></span>
              ))}
            </div>
            {visits.length === 0 && (
              <div className="absolute inset-x-0 top-3 text-center">
                <p className="text-lg font-semibold">{a.empty}</p>
                <p className="mt-1 text-muted-foreground">{a.emptyNext}</p>
              </div>
            )}
          </div>
          {visits.length > 0 && (
            <>
              <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm">
                {LOOKS.map((look) => <li key={look} className="flex items-center gap-2"><Dot look={look} /> {a.looks[look]}</li>)}
              </ul>
              <p className="mt-2 text-pretty text-sm text-muted-foreground">{a.chart}</p>
            </>
          )}
        </div>

        {topSources.length > 0 && (
          <div>
            <h2 className="text-sm text-muted-foreground">{a.sources}</h2>
            <ul className="mt-3 space-y-4">
              {topSources.map(([name, n]) => (
                <li key={name}>
                  <div className="flex justify-between gap-3 font-medium"><span className="min-w-0 truncate"><bdi>{name}</bdi></span><span className="tabular-nums">{n}</span></div>
                  <div className="mt-1.5 h-1.5 rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${(n / visits.length) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
};

/** One visit, told from left to right: where from, what was opened, what was done. */
const Story = ({ visit }: { visit: Visit }) => {
  const { a, t, locale, time } = useAdminTexts();
  const look = lookOf(visit);
  const actions = a.actions as Record<string, string>;
  const pages: Record<string, string> = {
    "/pricing": t.nav.pricing, "/contact": t.nav.contact, "/login": t.nav.login, "/auth": t.nav.login, "/register": t.nav.signup, "/profile": t.nav.profile,
    "/privacy": t.footer.legal.privacy.label, "/terms": t.footer.legal.terms.label,
  };
  const pageName = (path: string) => (languageOfHome(path) ? t.nav.editor : path.startsWith("/pravila") ? t.footer.rules : pages[path]) ?? path;
  const failure = visit.steps.find(({ what }) => what === "failed" || what === "limit")?.what;
  const other = visit.steps.find(({ what }) => actions[what] && what !== "failed" && what !== "limit")?.what;
  const outcome = worked(visit) ? (tookResult(visit) ? a.outcomes.took : a.outcomes.worked) : look === "bad" ? actions[failure!] : other ? actions[other] : a.outcomes.looked;
  const stayed = visit.seconds < 60 ? { n: Math.max(1, visit.seconds), unit: "second" } : { n: Math.round(visit.seconds / 60), unit: "minute" };
  const facts = [
    new Intl.NumberFormat(locale, { style: "unit", unit: stayed.unit, unitDisplay: "short" }).format(stayed.n),
    visit.device && (visit.device === "phone" ? a.phone : a.computer),
    isLanguage(visit.language) && LANGUAGES[visit.language].name,
  ].filter(Boolean).join(", ");
  const path = [visit.source ? sourceName(visit.source) : a.direct, ...visit.steps.map(({ what }) => actions[what] ?? pageName(what))];

  return (
    <li className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-4 py-5 sm:grid-cols-[4rem_minmax(0,1fr)_auto]">
      <time dateTime={visit.started_at} className="pt-px font-semibold tabular-nums">{time(visit.started_at)}</time>
      <div className="min-w-0">
        <p className="flex items-center gap-2.5 text-lg font-semibold leading-snug"><Dot look={look} /> {outcome}</p>
        <ol className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-muted-foreground">
          {path.map((step, i) => (
            <li key={i} className="flex min-w-0 items-center gap-1.5">
              {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden="true" />}
              <bdi className={cn("break-words", i > 0 && actions[visit.steps[i - 1].what] && "font-medium text-foreground")}>{step}</bdi>
            </li>
          ))}
        </ol>
      </div>
      <p className="text-sm text-muted-foreground max-sm:col-start-2 max-sm:mt-2 sm:pt-1">{facts}</p>
    </li>
  );
};

const Accounts = ({ accounts }: { accounts: Account[] }) => {
  const { a, locale, fullDay } = useAdminTexts();
  const active = accounts.filter(({ last_check }) => last_check);
  const quiet = accounts.filter(({ last_check }) => !last_check);
  const ago = (date: string) => {
    const days = Math.round((Date.parse(date) - Date.parse(dayOf(Date.now()))) / 86_400_000);
    return days < -30 ? fullDay(date) : new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(days, "day");
  };
  if (!accounts.length) return null;
  return (
    <section className="mt-14">
      <h2 className="mb-4 text-2xl font-bold tracking-tight">{a.accounts} <span className="font-normal text-muted-foreground">{accounts.length}</span></h2>
      <div className="divide-y divide-border rounded-2xl border border-border bg-card px-5 sm:px-8">
        {active.map((account) => (
          <div key={account.email} className="flex flex-wrap items-center justify-between gap-x-8 gap-y-1 py-4">
            <p className="flex min-w-0 items-center gap-2 text-lg font-medium"><bdi className="break-all">{account.email}</bdi>{account.plan !== "free" && <span className="rounded bg-accent px-1.5 py-0.5 text-xs font-semibold text-accent-foreground">Pro</span>}</p>
            <p className="flex flex-wrap gap-x-6 text-muted-foreground"><span>{a.lastCheck.replace("{when}", () => ago(account.last_check!))}</span><span>{a.checks.replace("{n}", String(account.checks))}</span></p>
          </div>
        ))}
        {quiet.length > 0 && (
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded py-4 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              {a.quiet.replace("{n}", String(quiet.length))}
              <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <ul className="space-y-2 pb-5">
              {quiet.map((account) => (
                <li key={account.email} className="flex flex-wrap justify-between gap-x-8"><bdi className="break-all">{account.email}</bdi><span className="text-sm text-muted-foreground">{a.joined.replace("{date}", () => fullDay(account.created_at))}</span></li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
};

export default Visits;
