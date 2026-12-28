import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { LANGUAGES } from "@/i18n/languages";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { clearDevice } from "@/lib/device";
import { readKeptWords, releaseWord } from "@/lib/keptWords";
import { FREE_CHECKS_PER_DAY, PRO_PAGES_PER_MONTH } from "@/lib/plans";
import { loadMyUsage, type MyUsage } from "@/lib/usage";

/** Everything that can be changed about the account, one line for each thing. */
const Account = ({ name, onRemoved }: { name: string; onRemoved: () => void }) => {
  const { user } = useAuth();
  const { t } = useLanguage();
  return (
    <dl className="divide-y divide-border">
      <Name name={name} />
      <Row label={t.labels.email}><span dir="ltr" className="break-all">{user?.email}</span></Row>
      <Plan />
      <Checks />
      <KeptWords />
      <Remove onRemoved={onRemoved} />
    </dl>
  );
};

const Row = ({ label, note, action, children }: { label: string; note?: string; action?: ReactNode; children?: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-5 first:pt-0 last:pb-0">
    <div className="min-w-0 flex-1 basis-60">
      <dt className={children ? "text-sm text-muted-foreground" : "text-lg font-medium"}>{label}</dt>
      {children && <dd className="mt-0.5 text-lg font-medium">{children}</dd>}
      {note && <dd className="mt-1 text-pretty text-muted-foreground">{note}</dd>}
    </div>
    {action}
  </div>
);

const Name = ({ name }: { name: string }) => {
  const { refreshUser } = useAuth();
  const { t } = useLanguage();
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

  if (draft === null) {
    return <Row label={t.labels.name} action={<Button variant="outline" onClick={() => setDraft(name)}>{t.profile.changeName}</Button>}><span className="break-words">{name}</span></Row>;
  }
  return (
    <Row label={t.labels.name}>
      <form onSubmit={save} className="mt-1 flex max-w-md gap-2">
        <Input autoFocus value={draft} maxLength={80} onChange={(event) => setDraft(event.target.value)} aria-label={t.labels.name} />
        <Button type="submit" disabled={!draft.trim()}>{t.profile.saveName}</Button>
      </form>
    </Row>
  );
};

/** Some languages end a date with a period, so at the end of a sentence there would be two. */
const withDate = (text: string, date: string) => text.replace("{date}", () => date).replace("..", ".");

/** What the payment service told us about the subscription. */
const useBilling = () => {
  const { user, isPro } = useAuth();
  const { language } = useLanguage();
  const billing = (user?.app_metadata ?? {}) as { plan?: string; canceling?: boolean; stripe_subscription_id?: string; stripe_period_end?: string };
  return {
    hasSubscription: isPro && !!billing.stripe_subscription_id,
    isCanceling: billing.canceling === true,
    isYearly: billing.plan === "yearly",
    periodEnd: billing.stripe_period_end
      ? new Date(billing.stripe_period_end).toLocaleDateString(LANGUAGES[language].locale, { day: "numeric", month: "long", year: "numeric" })
      : "",
  };
};

const Plan = () => {
  const { isPro, refreshUser } = useAuth();
  const { t } = useLanguage();
  const p = t.profile;
  const { hasSubscription, isCanceling, isYearly, periodEnd } = useBilling();
  const [asking, setAsking] = useState(false);

  const change = async (action: "cancel" | "reactivate") => {
    const { error } = await supabase.functions.invoke("cancel-subscription", { body: { action } });
    if (error) { toast.error(t.errors.subscription); return; }
    await refreshUser();
    setAsking(false);
    toast.success(action === "cancel" ? p.cancel.done : p.reactivated);
  };

  if (!isPro) {
    return <Row label={p.currentPlan} note={p.noSubscription} action={<Button asChild><Link to="/pricing">{p.upgradeToPro}</Link></Button>}>{p.freePlan}</Row>;
  }
  return (
    <Row
      label={p.currentPlan}
      note={hasSubscription && periodEnd ? withDate(isCanceling ? p.activeUntil : p.renewsOn, periodEnd) : undefined}
      action={hasSubscription && (isCanceling
        ? <BusyButton onClick={() => change("reactivate")}>{p.reactivate}</BusyButton>
        : <Button variant="outline" onClick={() => setAsking(true)}>{p.cancelSubscription}</Button>)}
    >
      {isYearly ? p.yearlyPro : p.proPlan}
      <Confirm open={asking} onOpenChange={setAsking} title={p.cancel.title} action={p.cancelSubscription} onConfirm={() => change("cancel")}>
        <p>{withDate(p.cancel.text, periodEnd)}</p>
      </Confirm>
    </Row>
  );
};

const Checks = () => {
  const { user, isPro } = useAuth();
  const { t, count } = useLanguage();
  const [usage, setUsage] = useState<MyUsage | null>(null);
  useEffect(() => { if (user) loadMyUsage().then(setUsage); }, [user]);

  const checks = usage?.checks ?? FREE_CHECKS_PER_DAY;
  return (
    <Row label={t.profile.checks}>
      {isPro
        ? `${Math.min(PRO_PAGES_PER_MONTH, usage?.pages ?? 0)} / ${PRO_PAGES_PER_MONTH} ${t.profile.pagesUsed}`
        : checks === 0 ? t.editor.checksNone : count(t.editor.checksLeft, checks)}
    </Row>
  );
};

/** Only there when the user has chosen such words in the editor. */
const KeptWords = () => {
  const { t } = useLanguage();
  const [words, setWords] = useState(readKeptWords);
  if (words.size === 0) return null;
  return (
    <Row label={t.profile.kept.title}>
      <span className="mt-1 flex flex-wrap gap-2 text-base font-normal">
        {[...words].map((word) => {
          const label = t.profile.kept.remove.replace("{word}", () => word);
          return (
            <span key={word} className="flex items-center gap-1 rounded-lg border border-border bg-background py-1 pe-1 ps-3">
              <span lang="bg" dir="ltr">{word}</span>
              <button
                type="button"
                onClick={() => setWords(releaseWord(word))}
                aria-label={label}
                title={label}
                className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          );
        })}
      </span>
    </Row>
  );
};

const Remove = ({ onRemoved }: { onRemoved: () => void }) => {
  const { t } = useLanguage();
  const { hasSubscription, isCanceling, periodEnd } = useBilling();
  const [asking, setAsking] = useState(false);
  const r = t.profile.remove;

  const remove = async () => {
    const { error } = await supabase.functions.invoke("delete-account", { body: { confirm: true } });
    if (error) { toast.error(r.failed); return; }
    clearDevice();
    onRemoved();
    // The account is gone, so only this browser has to forget it.
    await supabase.auth.signOut({ scope: "local" });
    toast.success(r.done);
  };

  return (
    <>
      <Row
        label={r.button}
        note={r.note}
        action={
          <Button variant="outline" onClick={() => setAsking(true)} className="border-destructive/50 text-destructive hover:bg-destructive hover:text-destructive-foreground dark:text-[#ff8f86] dark:hover:text-destructive-foreground">
            {r.button}
          </Button>
        }
      />
      <Confirm open={asking} onOpenChange={setAsking} title={r.title} action={r.button} isFinal onConfirm={remove}>
        <p>{r.text}</p>
        {hasSubscription && !isCanceling && <p>{withDate(r.withPlan, periodEnd)}</p>}
      </Confirm>
    </>
  );
};

/** A button that cannot be pressed twice while its answer is on the way. */
const BusyButton = ({ onClick, ...props }: Omit<React.ComponentProps<typeof Button>, "onClick"> & { onClick: () => Promise<void> }) => {
  const [busy, setBusy] = useState(false);
  return <Button disabled={busy} onClick={async () => { setBusy(true); try { await onClick(); } finally { setBusy(false); } }} {...props} />;
};

interface ConfirmProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  action: string;
  isFinal?: boolean;
  onConfirm: () => Promise<void>;
  children: ReactNode;
}

const Confirm = ({ open, onOpenChange, title, action, isFinal, onConfirm, children }: ConfirmProps) => {
  const { t } = useLanguage();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="w-[calc(100%-2rem)] max-w-md rounded-2xl">
        <AlertDialogTitle className="text-xl">{title}</AlertDialogTitle>
        <AlertDialogDescription asChild>
          <div className="space-y-3 text-pretty text-base text-muted-foreground">{children}</div>
        </AlertDialogDescription>
        <div className="mt-2 flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t.profile.back}</Button>
          <BusyButton variant={isFinal ? "destructive" : "default"} onClick={onConfirm}>{action}</BusyButton>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default Account;
