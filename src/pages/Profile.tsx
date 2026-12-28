import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FileText, Pencil, X } from "lucide-react";
import { toast } from "sonner";
import Footer from "@/components/Footer";
import Header from "@/components/Header";
import HistoryDrawer from "@/components/HistoryDrawer";
import Mistakes from "@/components/profile/Mistakes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { useAuth } from "@/hooks/useAuth";
import { usePageTitle } from "@/hooks/usePageTitle";
import { homePath, LANGUAGES } from "@/i18n/languages";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { loadHistory, type HistoryItem } from "@/lib/history";
import { readKeptWords, releaseWord } from "@/lib/keptWords";
import { mistakesPer100Words } from "@/lib/mistakes";
import { FREE_CHECKS_PER_DAY, PRO_PAGES_PER_MONTH } from "@/lib/plans";
import { loadMyUsage, type MyUsage } from "@/lib/usage";
import { cn } from "@/lib/utils";

/** One or two texts say nothing about a direction. */
const ENOUGH_TEXTS = 3;
const RECENT_TEXTS = 3;

const Profile = () => {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { t, language } = useLanguage();
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  usePageTitle(`${t.nav.profile} | GrammaBG`);

  useEffect(() => {
    if (!loading && !user) navigate("/login", { replace: true });
  }, [user, loading, navigate]);

  // Read again when the drawer closes, because the history can be deleted there.
  useEffect(() => {
    if (user && !historyOpen) loadHistory(user.id).then(setItems, () => setItems([]));
  }, [user, historyOpen]);

  if (loading || !user) {
    return <div className="grid min-h-screen place-items-center text-muted-foreground">{t.profile.loading}</div>;
  }

  const openText = ({ original, corrected }: HistoryItem) =>
    navigate(homePath(language), { state: { earlier: { original, corrected } } });

  return (
    <div className="page-glow flex min-h-screen flex-col">
      <Header />
      <main className="page-width flex-1 space-y-6 pb-20 pt-24 md:pt-28">
        <Name />
        {items ? <Mistakes items={items} /> : <div className="h-[480px] rounded-2xl border border-border bg-card" />}
        <div className="grid gap-6 md:grid-cols-2">
          <Usage />
          <Plan />
        </div>
        <div className="grid items-start gap-6 md:grid-cols-2">
          <Recent items={items ?? []} onOpen={openText} onSeeAll={() => setHistoryOpen(true)} />
          <KeptWords />
        </div>
      </main>
      <Footer />
      <HistoryDrawer open={historyOpen} onOpenChange={setHistoryOpen} onSelect={openText} />
    </div>
  );
};

const Panel = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="flex min-w-0 flex-col rounded-2xl border border-border bg-card p-5 sm:p-6">
    <h2 className="text-lg font-semibold">{title}</h2>
    {children}
  </section>
);

const Name = () => {
  const { user, refreshUser } = useAuth();
  const { t } = useLanguage();
  const meta = user?.user_metadata as { display_name?: string; full_name?: string } | undefined;
  const name = meta?.display_name || meta?.full_name || user?.email?.split("@")[0] || "";
  const [draft, setDraft] = useState<string | null>(null);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const next = draft?.trim();
    if (!next) return;
    const { error } = await supabase.auth.updateUser({ data: { display_name: next } });
    if (error) { toast.error(t.errors.generic); return; }
    await refreshUser();
    setDraft(null);
    toast.success(t.profile.nameSaved);
  };

  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      {draft === null ? (
        <h1 className="flex min-w-0 items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
          <span className="min-w-0 break-words">{t.profile.hello.replace("{name}", () => name)}</span>
          <button
            type="button"
            onClick={() => setDraft(name)}
            aria-label={t.profile.changeName}
            title={t.profile.changeName}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Pencil className="h-4 w-4" />
          </button>
        </h1>
      ) : (
        <form onSubmit={save} className="flex w-full max-w-md gap-2">
          <Input autoFocus value={draft} maxLength={80} onChange={(event) => setDraft(event.target.value)} aria-label={t.labels.name} className="h-11 text-lg md:text-lg" />
          <Button type="submit" className="h-11" disabled={!draft.trim()}>{t.profile.saveName}</Button>
        </form>
      )}
      <p className="min-w-0 truncate text-muted-foreground" dir="ltr">{user?.email}</p>
    </div>
  );
};

const Usage = () => {
  const { user, isPro } = useAuth();
  const { t, count } = useLanguage();
  const [usage, setUsage] = useState<MyUsage | null>(null);

  useEffect(() => { if (user) loadMyUsage().then(setUsage); }, [user]);

  const checks = usage?.checks ?? FREE_CHECKS_PER_DAY;
  const pages = Math.min(PRO_PAGES_PER_MONTH, usage?.pages ?? 0);
  return (
    <Panel title={t.profile.usage}>
      {isPro ? (
        <>
          <p className="mt-4 flex items-baseline gap-2 tabular-nums">
            <span className="text-3xl font-bold">{pages}</span>
            <span className="text-muted-foreground">/ {PRO_PAGES_PER_MONTH} {t.profile.pagesUsed}</span>
          </p>
          <Progress value={(pages / PRO_PAGES_PER_MONTH) * 100} className="mt-4 h-2" aria-label={t.profile.usage} />
        </>
      ) : (
        <>
          <p className="mt-4 text-xl font-semibold">{checks === 0 ? t.editor.checksNone : count(t.editor.checksLeft, checks)}</p>
          {/* One small sheet for every check of the day. */}
          <div aria-hidden="true" className="mt-4 flex max-w-sm gap-1.5">
            {Array.from({ length: FREE_CHECKS_PER_DAY }, (_, i) => (
              <span
                key={i}
                style={{ animationDelay: `${i * 45}ms` }}
                className={cn("note-in aspect-[3/4] flex-1 rounded-[4px] border", i < checks ? "border-primary bg-primary/85" : "border-dashed border-foreground/25")}
              />
            ))}
          </div>
        </>
      )}
      <p className="mt-auto pt-4 text-sm text-muted-foreground">{isPro ? t.profile.resetsMonthly : t.profile.resetsDaily}</p>
    </Panel>
  );
};

const Plan = () => {
  const { user, isPro, refreshUser } = useAuth();
  const { t, count } = useLanguage();
  const p = t.profile;
  const billing = (user?.app_metadata ?? {}) as { plan?: string; canceling?: boolean; stripe_subscription_id?: string; stripe_period_end?: string };
  const isCanceling = isPro && billing.canceling === true;
  const isYearly = billing.plan === "yearly";
  const daysLeft = billing.stripe_period_end
    ? Math.max(0, Math.ceil((new Date(billing.stripe_period_end).getTime() - Date.now()) / 86_400_000))
    : 0;
  const name = !isPro ? p.freePlan
    : isYearly ? (isCanceling ? p.yearlyProCanceling : p.yearlyPro)
    : (isCanceling ? p.proCanceling : p.proPlan);

  const change = async (action: "cancel" | "reactivate") => {
    if (action === "cancel" && (!billing.stripe_subscription_id || !confirm(p.cancelConfirm))) {
      if (!billing.stripe_subscription_id) toast.error(t.errors.subscription);
      return;
    }
    const { data, error } = await supabase.functions.invoke("cancel-subscription", { body: { action } });
    if (error) { toast.error(t.errors.subscription); return; }
    await refreshUser();
    toast.success(action === "cancel" ? `${p.cancelSuccess} ${data.cancel_at}` : p.reactivated);
  };

  return (
    <Panel title={p.currentPlan}>
      <p className="mt-4 text-xl font-semibold">{name}</p>
      {isPro ? (
        <>
          {isCanceling && <p className="mt-2 text-muted-foreground">{count(p.cancelingMsg, daysLeft)}</p>}
          <div className="mt-auto pt-5">
            {isCanceling
              ? <Button onClick={() => change("reactivate")}>{p.reactivate}</Button>
              : <Button variant="outline" onClick={() => change("cancel")}>{p.cancelSubscription}</Button>}
          </div>
        </>
      ) : (
        <>
          <p className="mt-2 text-pretty text-muted-foreground">Pro: {t.pricing.plans.pro.features.slice(0, 3).join(" · ")}</p>
          <div className="mt-auto pt-5"><Button asChild><Link to="/pricing">{p.upgradeToPro}</Link></Button></div>
        </>
      )}
    </Panel>
  );
};

const Recent = ({ items, onOpen, onSeeAll }: { items: HistoryItem[]; onOpen: (item: HistoryItem) => void; onSeeAll: () => void }) => {
  const { t, language } = useLanguage();
  const trend = mistakesPer100Words(items);
  const top = Math.max(...trend, 1);
  const number = new Intl.NumberFormat(LANGUAGES[language].locale, { maximumFractionDigits: 1 });

  return (
    <Panel title={t.profile.recent}>
      {items.length === 0 && <p className="mt-3 text-muted-foreground">{t.history.empty}</p>}
      <ul className="-mx-2 mt-3">
        {items.slice(0, RECENT_TEXTS).map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onOpen(item)}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-start transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span lang="bg" dir="ltr" className="min-w-0 flex-1 truncate">{item.title ?? item.corrected}</span>
              <span className="shrink-0 text-sm text-muted-foreground">
                {new Date(item.createdAt).toLocaleDateString(LANGUAGES[language].locale, { day: "numeric", month: "short" })}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {trend.length >= ENOUGH_TEXTS && (
        <div className="mt-4 border-t border-border pt-4">
          <h3 className="text-sm font-semibold">{t.profile.trend.title}</h3>
          <ol className="mt-3 flex items-end gap-2">
            {trend.map((value, i) => (
              <li key={i} className="flex max-w-16 flex-1 flex-col items-center gap-1 text-xs tabular-nums text-muted-foreground">
                {number.format(value)}
                <span className="note-in w-full rounded-t bg-primary/80" style={{ height: `${Math.max(3, (value / top) * 64)}px`, animationDelay: `${i * 60}ms` }} />
              </li>
            ))}
          </ol>
          <p className="mt-2 text-sm text-muted-foreground">{t.profile.trend.note}</p>
        </div>
      )}
      {items.length > 0 && <div className="mt-auto pt-4"><Button variant="outline" onClick={onSeeAll}>{t.profile.seeAll}</Button></div>}
    </Panel>
  );
};

const KeptWords = () => {
  const { t } = useLanguage();
  const [words, setWords] = useState(readKeptWords);
  const { title, empty, remove } = t.profile.kept;

  return (
    <Panel title={title}>
      {words.size === 0 ? (
        <p className="mt-3 text-pretty text-muted-foreground">{empty}</p>
      ) : (
        <ul className="mt-4 flex flex-wrap gap-2">
          {[...words].map((word) => (
            <li key={word} className="flex items-center gap-1 rounded-lg border border-border bg-background py-1 pe-1 ps-3">
              <span lang="bg" dir="ltr">{word}</span>
              <button
                type="button"
                onClick={() => setWords(releaseWord(word))}
                aria-label={remove.replace("{word}", () => word)}
                title={remove.replace("{word}", () => word)}
                className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
};

export default Profile;
