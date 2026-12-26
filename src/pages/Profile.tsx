import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Mail, User as UserIcon, Gauge, CreditCard, ArrowLeft, Clock } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import Logo from "@/components/Logo";
import { supabase } from "@/integrations/supabase/client";
import { FREE_CHECKS_PER_DAY, PRO_PAGES_PER_MONTH } from "@/lib/plans";
import { loadMyUsage, type MyUsage } from "@/lib/usage";

const Profile = () => {
  const navigate = useNavigate();
  const { user, loading, isPro, refreshUser } = useAuth();
  const { t } = useLanguage();
  const [usage, setUsage] = useState<MyUsage | null>(null);
  const [loadingUsage, setLoadingUsage] = useState(true);

  const meta = (user?.user_metadata as { display_name?: string } | null) ?? null;
  const billing = (user?.app_metadata as { plan?: string; canceling?: boolean; stripe_subscription_id?: string; stripe_period_end?: string } | null) ?? null;
  const isCanceling = billing?.canceling === true;

  const periodEnd = billing?.stripe_period_end;
  const daysLeft = periodEnd
    ? Math.ceil((new Date(periodEnd).getTime() - new Date().getTime()) / (1000 * 3600 * 24))
    : 0;

  const planLabel = isPro
    ? billing?.plan === 'yearly'
      ? (isCanceling ? t.profile.yearlyProCanceling : t.profile.yearlyPro)
      : (isCanceling ? t.profile.proCanceling : t.profile.proPlan)
    : t.profile.freePlan;

  const handleCancelSubscription = async () => {
    if (!billing?.stripe_subscription_id) { toast.error(t.errors.subscription); return; }
    if (!confirm(t.profile.cancelConfirm)) return;
    try {
      const { data, error } = await supabase.functions.invoke('cancel-subscription', {
        body: { action: 'cancel' }
      });
      if (error) throw error;
      await refreshUser();
      toast.success(`${t.profile.cancelSuccess} ${data.cancel_at}`);
    } catch (err: any) {
      console.error("Cancel error:", err);
      toast.error(t.errors.subscription);
    }
  };

  const handleReactivate = async () => {
    try {
      const { error } = await supabase.functions.invoke('cancel-subscription', {
        body: { action: 'reactivate' }
      });
      if (error) throw error;
      await refreshUser();
      toast.success(t.profile.reactivated);
    } catch (err) {
      toast.error(t.errors.subscription);
    }
  };

  useEffect(() => {
    if (!loading && !user) navigate("/login", { replace: true });
  }, [user, loading, navigate]);

  useEffect(() => {
    if (!user) return;
    loadMyUsage().then(setUsage).finally(() => setLoadingUsage(false));
  }, [user]);

  if (loading || !user || loadingUsage) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-muted-foreground">
        {t.profile.loading}
      </div>
    );
  }

  const total = isPro ? PRO_PAGES_PER_MONTH : FREE_CHECKS_PER_DAY;
  const used = !usage ? 0 : isPro ? Math.min(total, usage.pages) : total - usage.checks;

  const displayName = meta?.display_name ?? user.email?.split("@")[0] ?? "User";
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <div className="min-h-screen bg-background text-foreground font-sans">
      <header className="sticky top-0 z-40 w-full border-b border-border/50 bg-background/70 backdrop-blur-xl">
        <div className="container flex h-16 items-center justify-between">
          <Logo />
          <Link to="/">
            <Button variant="ghost" size="sm">
              <ArrowLeft className="h-4 w-4 mr-2" /> {t.profile.back}
            </Button>
          </Link>
        </div>
      </header>

      <main className="container max-w-3xl py-12 md:py-16 space-y-6">
        <div>
          <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight">
            {t.profile.title} <span className="text-gradient-emerald">{t.profile.titleAccent}</span>
          </h1>
          <p className="text-muted-foreground mt-2 text-sm">{t.profile.subtitle}</p>
        </div>

        {/* Account */}
        <Card className="p-6 border-border/60 bg-card/60 backdrop-blur-xl rounded-2xl">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 rounded-full bg-gradient-emerald flex items-center justify-center text-lg font-semibold text-primary-foreground shadow-emerald shrink-0">
              {initial}
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold">{t.profile.account}</h2>
              <p className="text-xs text-muted-foreground">{t.profile.accountSubtitle}</p>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-border/60 bg-background/40 p-4">
              <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
                <UserIcon className="h-3.5 w-3.5" /> {t.profile.userName}
              </div>
              <p className="mt-1.5 font-medium truncate">{displayName}</p>
            </div>
            <div className="rounded-xl border border-border/60 bg-background/40 p-4">
              <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
                <Mail className="h-3.5 w-3.5" /> {t.labels.email}
              </div>
              <p className="mt-1.5 font-medium truncate">{user.email}</p>
            </div>
          </div>
        </Card>

        {/* Usage */}
        <Card className="p-6 border-border/60 bg-card/60 backdrop-blur-xl rounded-2xl">
          <div className="flex items-center gap-3 mb-5">
            <div className="h-10 w-10 rounded-xl bg-secondary text-primary flex items-center justify-center">
              <Gauge className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold">{t.profile.usage}</h2>
              <p className="text-xs text-muted-foreground">{isPro ? t.profile.usageMonth : t.profile.usageToday}</p>
            </div>
          </div>
          <p className="flex items-baseline gap-2 tabular-nums">
            <span className="font-display text-3xl font-bold">{used}</span>
            <span className="text-muted-foreground">/ {total} {isPro ? t.profile.pagesUsed : t.profile.checksUsed}</span>
          </p>
          <Progress value={(used / total) * 100} className="mt-3 h-2" aria-label={t.profile.usage} />
          <p className="mt-3 text-sm text-muted-foreground">{isPro ? t.profile.resetsMonthly : t.profile.resetsDaily}</p>
        </Card>

        {/* Subscription */}
        <Card className="p-6 border-border/60 bg-card/60 backdrop-blur-xl rounded-2xl">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-secondary text-primary flex items-center justify-center">
              <CreditCard className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold">{t.profile.subscription}</h2>
              <p className="text-xs text-muted-foreground">{t.profile.currentPlan}</p>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-4 rounded-xl border border-border/60 bg-background/40 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">{t.profile.currentPlan}</p>
                <p className="mt-1 font-display text-xl font-semibold">{planLabel}</p>
              </div>
              {!isPro ? (
                <Link to="/pricing">
                  <Button className="bg-primary text-primary-foreground hover:bg-primary/90">{t.profile.upgradeToPro}</Button>
                </Link>
              ) : isCanceling ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-secondary/60 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                  <Clock className="h-3 w-3" /> {t.profile.canceling}
                </span>
              ) : (
                <Button variant="outline" className="border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={handleCancelSubscription}>
                  {t.profile.cancelSubscription}
                </Button>
              )}
            </div>

            {isCanceling && (
              <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs text-muted-foreground">
                {t.profile.cancelingMsg} <span className="font-semibold text-foreground">{daysLeft}</span> {t.profile.cancelingMsg2}
                <button onClick={handleReactivate} className="ml-2 text-primary underline hover:no-underline font-medium">{t.profile.reactivate}</button>
              </div>
            )}
          </div>
        </Card>
      </main>
    </div>
  );
};

export default Profile;