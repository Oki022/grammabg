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
  COST_KINDS, columnOf, columnsOf, dayOf, isReady, LIMITS, loadReport, lookOf, readyLetters, sourceName, sumOf, TIME_ZONE, tookResult, UNUSUAL, worked,
  type Account, type Look, type Report, type Today, type Visit,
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
            <Costs report={report} days={loaded.days} />
            <ReadyLetters visits={report.visits} />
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

const useMoney = () => {
  const { locale } = useAdminTexts();
  /** One check costs a small part of a cent, so small amounts show more digits. */
  return (dollars: number, digits = dollars === 0 || dollars >= 1 ? 2 : dollars >= 0.01 ? 3 : 5) => {
    return new Intl.NumberFormat(locale, { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(dollars);
  };
};

/** What the model cost, and whether somebody is using it up. */
const Costs = ({ report, days }: { report: Report; days: number }) => {
  const { a, locale, shortDay, fullDay } = useAdminTexts();
  const money = useMoney();
  const { spending, today } = report;
  const paid = spending.filter(({ kind }) => (COST_KINDS as readonly string[]).includes(kind));
  const total = sumOf(paid, "cost");
  const checks = sumOf(paid, "checks");
  const tokens = sumOf(paid, "input_tokens") + sumOf(paid, "output_tokens");
  const kinds = COST_KINDS.map((kind) => ({ kind, cost: sumOf(paid.filter((row) => row.kind === kind), "cost") })).filter(({ cost }) => cost > 0).sort((x, y) => y.cost - x.cost);
  const columns = days > 1 ? columnsOf(days).map((day) => ({ day, cost: sumOf(paid.filter((row) => row.day === day), "cost") })) : [];
  const highest = Math.max(...columns.map(({ cost }) => cost));
  const isNamed = (i: number) => days === 7 || (columns.length - 1 - i) % 7 === 0;
  const unusual = (Object.keys(LIMITS) as (keyof Today)[]).filter((name) => today[name] >= UNUSUAL[name]);
  const ofKind = (kind: string) => sumOf(spending.filter((row) => row.kind === kind), "checks");

  return (
    <section className="mt-6 grid rounded-2xl border border-border bg-card lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="min-w-0 p-5 sm:p-8">
        <h2 className="text-xl font-bold tracking-tight">{a.spending.title}</h2>
        {total === 0 ? <p className="mt-3 text-muted-foreground">{a.spending.empty}</p> : (
          <>
            <div className="mt-3 flex flex-wrap items-baseline gap-x-6 gap-y-1">
              <p className="font-display text-5xl font-bold leading-tight tabular-nums">{money(total)}</p>
              {checks > 0 && <p className="text-muted-foreground"><span className="font-semibold text-foreground">{money(total / checks)}</span> {a.spending.perCheck}</p>}
              <p className="text-muted-foreground"><span className="font-semibold text-foreground">{new Intl.NumberFormat(locale).format(tokens)}</span> {a.spending.tokens}</p>
            </div>
            {columns.length > 0 && (
              <div dir="ltr" className="mt-6">
                <div className="flex h-24 items-end gap-[2px] border-b border-border">
                  {columns.map(({ day, cost }) => (
                    <div key={day} tabIndex={cost > 0 ? 0 : undefined} role={cost > 0 ? "img" : undefined} aria-label={cost > 0 ? `${shortDay(day)}: ${money(cost)}` : undefined} className="group relative flex h-full flex-1 items-end justify-center rounded-t focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      {cost > 0 && (
                        <>
                          <span className="w-full max-w-6 rounded-t bg-primary" style={{ height: `max(3px, ${(cost / highest) * 100}%)` }} />
                          <span className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs font-medium text-background group-hover:block group-focus-visible:block">{shortDay(day)}: {money(cost)}</span>
                        </>
                      )}
                    </div>
                  ))}
                </div>
                <div aria-hidden="true" className="flex gap-[2px] pt-1.5 text-xs tabular-nums text-muted-foreground">
                  {columns.map(({ day }, i) => <span key={day} className="flex h-4 min-w-0 flex-1 justify-center"><span className="whitespace-nowrap">{isNamed(i) && shortDay(day)}</span></span>)}
                </div>
              </div>
            )}
            <dl className="mt-5 grid gap-x-10 gap-y-2 sm:grid-cols-2">
              {kinds.map(({ kind, cost }) => <div key={kind} className="flex justify-between gap-4"><dt className="text-muted-foreground">{a.spending.kinds[kind]}</dt><dd className="font-semibold tabular-nums">{money(cost, cost >= 0.0005 ? 3 : 5)}</dd></div>)}
            </dl>
          </>
        )}
        {report.spending_since && <p className="mt-5 text-pretty text-sm text-muted-foreground">{a.spending.note.replace("{date}", () => fullDay(report.spending_since!)).replace("..", ".")}</p>}
      </div>

      <div className="min-w-0 border-t border-border p-5 sm:p-8 lg:border-s lg:border-t-0">
        <h2 className="text-xl font-bold tracking-tight">{a.guard.title}</h2>
        <p className="mt-3 flex items-center gap-2.5 font-medium"><Dot look={unusual.length ? "bad" : "good"} /> {unusual.length ? a.guard.busy : a.guard.calm}</p>
        <dl className="mt-5 space-y-4">
          {(Object.keys(LIMITS) as (keyof Today)[]).map((name) => (
            <div key={name}>
              <div className="flex justify-between gap-4">
                <dt className={unusual.includes(name) ? "font-semibold" : "text-muted-foreground"}>{a.guard[name]}</dt>
                <dd className="whitespace-nowrap tabular-nums"><span className="font-semibold">{today[name]}</span> <span className="text-muted-foreground">/ {LIMITS[name]}</span></dd>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary"><div className={cn("h-full rounded-full", unusual.includes(name) ? "bg-destructive" : "bg-primary")} style={{ width: `${Math.min(100, (today[name] / LIMITS[name]) * 100)}%` }} /></div>
            </div>
          ))}
          {(["refused", "failed"] as const).map((kind) => <div key={kind} className="flex justify-between gap-4"><dt className="text-muted-foreground">{a.guard[kind]}</dt><dd className="font-semibold tabular-nums">{ofKind(kind)}</dd></div>)}
        </dl>
      </div>
    </section>
  );
};

/** Which ready letters of the profile people use. This decides whether they stay there. */
const ReadyLetters = ({ visits }: { visits: Visit[] }) => {
  const { a } = useAdminTexts();
  const letters = readyLetters(visits);
  return (
    <section className="mt-6 rounded-2xl border border-border bg-card p-5 sm:p-8">
      <h2 className="text-xl font-bold tracking-tight">{a.ready.title}</h2>
      {letters.length === 0 ? <p className="mt-3 text-muted-foreground">{a.ready.empty}</p> : (
        <dl className="mt-4 grid gap-x-10 gap-y-2 sm:grid-cols-2">
          {letters.map(({ id, count }) => <div key={id} className="flex justify-between gap-4"><dt className="text-muted-foreground">{a.ready[id]}</dt><dd className="font-semibold tabular-nums">{count}</dd></div>)}
        </dl>
      )}
    </section>
  );
};

/** One visit, told from left to right: where from, what was opened, what was done. */
const Story = ({ visit }: { visit: Visit }) => {
  const { a, t, locale, time } = useAdminTexts();
  const look = lookOf(visit);
  // The story does not say which letter it was: that is nobody's business, only the sums count.
  const actions: Record<string, string> = { ...a.actions, ...Object.fromEntries(visit.steps.filter(({ what }) => isReady(what)).map(({ what }) => [what, a.ready.action])) };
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
  const isRepeated = (i: number) => i > 1 && isReady(visit.steps[i - 1].what) && isReady(visit.steps[i - 2].what);

  return (
    <li className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-4 py-5 sm:grid-cols-[4rem_minmax(0,1fr)_auto]">
      <time dateTime={visit.started_at} className="pt-px font-semibold tabular-nums">{time(visit.started_at)}</time>
      <div className="min-w-0">
        <p className="flex items-center gap-2.5 text-lg font-semibold leading-snug"><Dot look={look} /> {outcome}</p>
        <ol className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-muted-foreground">
          {path.map((step, i) => !isRepeated(i) && (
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
