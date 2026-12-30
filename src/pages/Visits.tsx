import { useEffect, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { usePageTitle } from "@/hooks/usePageTitle";
import { LANGUAGES, type Language } from "@/i18n/languages";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import NotFound from "./NotFound";

/**
 * Who came, when, and whether they did what they came for. Only the owner can open it: the database checks that.
 * Its texts are Turkish only and stand here, because no visitor ever sees them.
 */
interface Visit {
  id: string;
  started_at: string;
  seconds: number;
  device: string | null;
  language: string | null;
  source: string | null;
  country: string | null;
  steps: { at: number; what: string }[];
}

interface Account {
  email: string;
  created_at: string;
  last_sign_in_at: string | null;
  plan: string;
  last_check: string | null;
  checks: number;
}

interface Report {
  visits: Visit[];
  accounts: Account[];
}

const RANGES = [{ days: 1, label: "Bugün" }, { days: 7, label: "7 gün" }, { days: 30, label: "30 gün" }];
const DID: Record<string, string> = {
  text: "Metin düzeltti", document: "Word ya da PDF düzeltti", letter: "Mektup açıklattı", copy: "Kopyaladı", download: "Dosya indirdi",
  limit: "Günlük sınıra takıldı", failed: "Hata aldı", register: "Hesap açtı", checkout: "Ödeme sayfasına gitti", message: "Sana mesaj yazdı",
};
const PAGES: Record<string, string> = {
  "/": "Ana sayfa", "/pricing": "Fiyatlar", "/contact": "İletişim", "/login": "Giriş", "/auth": "Giriş", "/register": "Kayıt", "/profile": "Profil",
  "/privacy": "Gizlilik", "/terms": "Koşullar", "/pravila": "Yazım kuralları", "/forgot-password": "Şifremi unuttum", "/new-password": "Yeni şifre",
};
const WORK = ["text", "document", "letter"];

const TIME_ZONE = "Europe/Sofia";
const dayOf = (date: string) => new Date(date).toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long", timeZone: TIME_ZONE });
const shortDay = (date: string) => new Date(date).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: TIME_ZONE });
const timeOf = (date: number | string) => new Date(date).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });
const lasted = (seconds: number) => (seconds < 60 ? `${seconds} sn` : `${Math.round(seconds / 60)} dk`);

const pageName = (path: string) => PAGES[path] ?? (LANGUAGES[path.slice(1) as Language] ? "Ana sayfa" : path);
const nameIn = (type: "region" | "language", code: string) => {
  try { return new Intl.DisplayNames("tr", { type }).of(code) ?? code; } catch { return code; }
};

const has = (visit: Visit, ...actions: string[]) => visit.steps.some(({ what }) => actions.includes(what));
const worked = (visit: Visit) => has(visit, ...WORK);

/** The one thing to know about a visit. */
const outcome = (visit: Visit): { text: string; look: "good" | "bad" | "plain" } => {
  if (worked(visit)) return { text: has(visit, "copy", "download") ? "İşini yaptı, sonucu aldı" : "İşini yaptı", look: "good" };
  if (has(visit, "failed")) return { text: "Hata aldı", look: "bad" };
  if (has(visit, "limit")) return { text: "Sınıra takıldı", look: "bad" };
  const other = visit.steps.find(({ what }) => DID[what]);
  return other ? { text: DID[other.what], look: "good" } : { text: "Baktı, çıktı", look: "plain" };
};

const Visits = () => {
  const { user, loading } = useAuth();
  const [days, setDays] = useState(1);
  const [report, setReport] = useState<Report | "refused" | "failed" | null>(null);
  const [asked, setAsked] = useState(0);
  usePageTitle("Ziyaretler | GrammaBG");

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let left = false;
    // The database types were generated before this function existed.
    const rpc = supabase.rpc.bind(supabase) as unknown as (name: string, args: object) => PromiseLike<{ data: unknown; error: { code?: string } | null }>;
    rpc("owner_report", { p_days: days }).then(({ data, error }) => {
      if (!left) setReport(error ? (error.code === "42501" ? "refused" : "failed") : (data as Report));
    });
    return () => { left = true; };
  }, [userId, days, asked]);

  const byDay = useMemo(() => {
    const groups = new Map<string, Visit[]>();
    if (report && typeof report === "object") for (const visit of report.visits) groups.set(dayOf(visit.started_at), [...(groups.get(dayOf(visit.started_at)) ?? []), visit]);
    return [...groups];
  }, [report]);

  if (loading || (user && !report)) return <div className="min-h-screen" />;
  if (!user || report === "refused") return <NotFound />;

  return (
    <div lang="tr" dir="ltr" className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="page-width flex-1 pb-20 pt-24 lg:pt-32">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Ziyaretler</h1>
          <div role="group" aria-label="Süre" className="flex gap-2">
            {RANGES.map((range) => (
              <Button key={range.days} variant={range.days === days ? "default" : "outline"} aria-pressed={range.days === days} onClick={() => { setDays(range.days); setAsked((n) => n + 1); }}>{range.label}</Button>
            ))}
          </div>
        </div>

        {typeof report !== "object" || !report ? (
          <p className="mt-10">Liste gelmedi. <button type="button" className="font-medium text-primary hover:underline" onClick={() => setAsked((n) => n + 1)}>Yeniden dene</button></p>
        ) : (
          <>
            <p className="mt-6 max-w-2xl text-pretty text-xl leading-relaxed">
              {report.visits.length === 0
                ? "Bu sürede kayıtlı ziyaret yok."
                : <><b>{report.visits.length}</b> ziyaret. <b>{report.visits.filter(worked).length}</b> tanesi işini yaptı, <b>{report.visits.filter((visit) => worked(visit) && has(visit, "copy", "download")).length}</b> tanesi sonucu alıp gitti.</>}
            </p>
            <p className="mt-2 max-w-2xl text-pretty text-sm text-muted-foreground">
              Senin ziyaretlerin, robotlar ve istatistiği reddedenler sayılmaz. Aynı kişi iki kez girerse iki ziyarettir. Kayıtlar 90 gün durur.
              {report.visits.length === 1000 && " Yalnızca son 1000 ziyaret görünüyor."}
            </p>

            {byDay.map(([day, visits]) => (
              <section key={day} className="mt-10">
                <h2 className="text-lg font-semibold">{day}</h2>
                <ul className="mt-3 divide-y divide-border border-y border-border">
                  {visits.map((visit) => <Row key={visit.id} visit={visit} />)}
                </ul>
              </section>
            ))}

            <section className="mt-16">
              <h2 className="text-2xl font-bold tracking-tight">Hesabı olanlar</h2>
              <p className="mt-1 text-sm text-muted-foreground">{report.accounts.length} hesap. Son kullananlar üstte.</p>
              <ul className="mt-4 divide-y divide-border border-y border-border">
                {report.accounts.map((account) => (
                  <li key={account.email} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
                    <span className="min-w-0 break-all font-medium">{account.email} {account.plan !== "free" && <span className="ms-1 rounded bg-accent px-1.5 py-0.5 text-xs font-semibold text-accent-foreground">Pro</span>}</span>
                    <span className="text-sm text-muted-foreground">
                      {account.last_check ? `Son kontrol ${shortDay(account.last_check)}` : "Hiç kontrol yapmadı"}
                      {`, ${days === 1 ? "bugün" : `${days} günde`} ${account.checks} kontrol. `}
                      {account.last_sign_in_at && `Son giriş ${shortDay(account.last_sign_in_at)}. `}
                      {`Kayıt ${shortDay(account.created_at)}.`}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </main>
    </div>
  );
};

const Row = ({ visit }: { visit: Visit }) => {
  const { text, look } = outcome(visit);
  const start = new Date(visit.started_at).getTime();
  const facts = [
    visit.source ? `${visit.source} üzerinden` : "Doğrudan",
    visit.country && nameIn("region", visit.country),
    visit.device === "phone" ? "telefon" : "bilgisayar",
    visit.language && nameIn("language", visit.language),
  ].filter(Boolean).join(", ");
  return (
    <li>
      <details className="group">
        <summary className="grid cursor-pointer list-none grid-cols-[3.5rem_minmax(0,1fr)_auto_1rem] items-center gap-x-3 rounded py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <time dateTime={visit.started_at} className="font-semibold tabular-nums">{timeOf(start)}</time>
          <span className="min-w-0 sm:flex sm:items-baseline sm:gap-4">
            <span className={cn("block font-medium sm:w-56 sm:shrink-0", look === "good" && "text-primary", look === "bad" && "text-destructive dark:text-[#ff8f86]")}>{text}</span>
            <span className="block text-sm text-muted-foreground">{facts}</span>
          </span>
          <span className="text-sm tabular-nums text-muted-foreground">{lasted(visit.seconds)}</span>
          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <ol className="space-y-1 pb-4 ps-[4.25rem] text-sm">
          {visit.steps.map(({ at, what }, i) => (
            <li key={i} className="flex gap-3"><span className="tabular-nums text-muted-foreground">{timeOf(start + at * 1000)}</span>{DID[what] ?? pageName(what)}</li>
          ))}
        </ol>
      </details>
    </li>
  );
};

export default Visits;
