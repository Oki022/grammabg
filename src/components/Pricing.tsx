import { useState } from "react";
import { Check } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { formatPrice, PRICES } from "@/lib/plans";
import { cn } from "@/lib/utils";

const CHECKOUT_URL = "https://qpfrckcumebcvwljdxfw.supabase.co/functions/v1/create-checkout-session";

type Period = keyof typeof PRICES;

const yearlyPerMonth = PRICES.yearly.amount / 12;
const savedPercent = Math.floor((1 - yearlyPerMonth / PRICES.monthly.amount) * 100);

const Pricing = () => {
  const { user, isPro } = useAuth();
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const [period, setPeriod] = useState<Period>("monthly");
  const [opening, setOpening] = useState(false);
  const p = t.pricing;

  const goToEditor = () => {
    if (window.location.pathname !== "/") navigate("/");
    window.scrollTo({ top: 0, behavior: "smooth" });
    document.getElementById("source")?.focus({ preventScroll: true });
  };

  const checkout = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      toast.info(p.loginFirst);
      navigate("/login");
      return;
    }
    setOpening(true);
    try {
      const response = await fetch(CHECKOUT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ priceId: PRICES[period].priceId, userId: session.user.id }),
      });
      const { url } = await response.json();
      if (!url) throw new Error("No checkout url");
      window.location.href = url;
    } catch {
      toast.error(p.checkoutError);
      setOpening(false);
    }
  };

  return (
    <section id="pricing" className="page-width scroll-mt-16 py-16 md:py-24">
      <div className="grid gap-8 md:grid-cols-[4fr_8fr] md:gap-12">
        <div>
          <h2 className="font-display text-3xl font-bold tracking-tight md:text-4xl">{p.title}</h2>
          <p className="mt-4 max-w-md text-pretty text-lg leading-relaxed text-muted-foreground">{p.subtitle}</p>
          <div role="group" aria-label={p.title} className="mt-6 inline-flex rounded-lg bg-foreground/[0.07] p-1">
            {(["monthly", "yearly"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={period === value}
                onClick={() => setPeriod(value)}
                className={cn(
                  "h-9 rounded-md px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  period === value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {p[value]}
              </button>
            ))}
          </div>
        </div>

        <div className="grid overflow-hidden rounded-2xl border border-border bg-card shadow-card-premium md:grid-cols-2">
          <PlanCard name={p.plans.free.name} desc={p.plans.free.desc} features={p.plans.free.features}>
            <p className="font-display text-5xl font-bold tracking-tight md:min-h-[112px]">{formatPrice(0, language)}</p>
            <Button variant="outline" size="lg" className="w-full max-md:mt-5" onClick={goToEditor}>{p.plans.free.cta}</Button>
          </PlanCard>

          <PlanCard
            name={p.plans.pro.name}
            desc={p.plans.pro.desc}
            features={p.plans.pro.features}
            className="border-t border-border bg-accent/40 md:border-l md:border-t-0"
          >
            <div className="min-h-[112px]">
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-display text-5xl font-bold tracking-tight tabular-nums">{formatPrice(PRICES[period].amount, language)}</span>
                <span className="text-muted-foreground">{period === "monthly" ? p.perMonth : p.perYear}</span>
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                {period === "yearly"
                  ? `${p.equals.replace("{price}", formatPrice(Math.round(yearlyPerMonth * 100) / 100, language))} (${p.save.replace("{n}", String(savedPercent))})`
                  : p.cancelAnytime}
              </p>
            </div>
            <Button variant="emerald" size="lg" className="w-full" disabled={isPro || opening} onClick={checkout}>
              {isPro && user ? p.currentPlan : p.plans.pro.cta}
            </Button>
          </PlanCard>
        </div>
      </div>
    </section>
  );
};

interface PlanCardProps {
  name: string;
  desc: string;
  features: string[];
  className?: string;
  children: React.ReactNode;
}

const PlanCard = ({ name, desc, features, className, children }: PlanCardProps) => (
  <div className={cn("flex flex-col p-6 sm:p-8", className)}>
    <h3 className="text-lg font-semibold">{name}</h3>
    <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
    <div className="mt-6">{children}</div>
    <ul className="mt-6 space-y-3">
      {features.map((feature) => (
        <li key={feature} className="flex items-start gap-2.5">
          <Check className="mt-1 h-4 w-4 shrink-0 text-primary" strokeWidth={2.5} aria-hidden="true" />
          {feature}
        </li>
      ))}
    </ul>
  </div>
);

export default Pricing;
