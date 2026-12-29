import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { z } from "zod";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import Logo from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { usePageTitle } from "@/hooks/usePageTitle";
import { homePath } from "@/i18n/languages";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";

const MIN_PASSWORD = 6;

let opening: Promise<unknown> | undefined;
/** The link of the mail works once, so it is opened once, however often the page is drawn. */
const openLink = (tokenHash: string) => (opening ??= supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash }).then(({ error }) => error));

/** "forgot" asks for the link. "new" is where the link of the e-mail leads: whoever opens it is signed in and chooses a password. */
const Password = ({ mode }: { mode: "forgot" | "new" }) => {
  const { t } = useLanguage();
  const { user, loading } = useAuth();
  const a = t.auth;
  const [tokenHash] = useState(() => (mode === "new" ? new URLSearchParams(window.location.search).get("token_hash") : null));
  /** With a link in the address, only that link counts, not somebody who is signed in here already. */
  const [link, setLink] = useState<"opening" | "failed" | "done">(tokenHash ? "opening" : "done");

  useEffect(() => {
    if (!tokenHash) return;
    // The link must not stay in the address or in the history of the browser.
    window.history.replaceState(window.history.state, "", window.location.pathname);
    openLink(tokenHash).then((error) => setLink(error ? "failed" : "done"), () => setLink("failed"));
  }, [tokenHash]);

  usePageTitle(`${mode === "new" ? a.newPassword : a.forgotTitle} | GrammaBG`);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-12">
      <div className="mb-8"><Logo /></div>
      <LanguageSwitcher className="mb-4" />
      <Card className="w-full max-w-md rounded-2xl border-border/60 bg-card p-8 shadow-card-premium">
        <h1 className="mb-2 text-2xl font-bold tracking-tight">{mode === "new" ? a.newPassword : a.forgotTitle}</h1>
        {mode === "forgot" ? <AskForLink /> : loading || link === "opening" ? <p className="text-muted-foreground">{t.common.loading}</p> : user && link === "done" ? <ChoosePassword email={user.email} /> : (
          <>
            <p role="alert" className="mb-6 text-pretty text-muted-foreground">{a.linkExpired}</p>
            <Button asChild variant="emerald" size="lg" className="w-full"><Link to="/forgot-password">{a.newLink}</Link></Button>
          </>
        )}
      </Card>
    </div>
  );
};

const AskForLink = () => {
  const { t } = useLanguage();
  const a = t.auth;
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const address = z.string().trim().email().max(255).safeParse(email);
    if (!address.success) { toast.error(t.errors.invalidEmail); return; }
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(address.data, { redirectTo: `${window.location.origin}/new-password` });
    setBusy(false);
    if (error) toast.error(error.status === 429 ? a.tooMany : t.errors.generic);
    else setSentTo(address.data);
  };

  // The answer is the same with and without an account, so that nobody can find out who has one.
  return (
    <>
      {sentTo ? <p role="status" className="text-pretty text-muted-foreground">{a.linkSent.replace("{email}", () => `\u2068${sentTo}\u2069`)}</p> : (
        <form onSubmit={send} noValidate className="space-y-4">
          <p className="text-pretty text-muted-foreground">{a.forgotIntro}</p>
          <div className="space-y-2">
            <Label htmlFor="email">{t.labels.email}</Label>
            <Input id="email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(ev) => setEmail(ev.target.value)} className="rounded-xl" />
          </div>
          <Button type="submit" variant="emerald" size="lg" className="w-full" disabled={busy}>{busy ? t.common.loading : a.sendLink}</Button>
        </form>
      )}
      <p className="mt-6 text-center text-sm"><Link to="/login" className="font-medium text-primary hover:underline">{a.backToSignIn}</Link></p>
    </>
  );
};

const ChoosePassword = ({ email }: { email?: string }) => {
  const { t, language } = useLanguage();
  const a = t.auth;
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const isDifferent = again.length > 0 && again !== password;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (password.length < MIN_PASSWORD) { toast.error(t.errors.passwordTooShort); return; }
    if (password !== again) { toast.error(a.passwordMismatch); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setBusy(false);
      toast.error(error.code === "same_password" ? a.samePassword : error.status === 429 ? a.tooMany : t.errors.generic);
      return;
    }
    // Whoever knew the old password is signed out everywhere else.
    await supabase.auth.signOut({ scope: "others" });
    toast.success(a.passwordSaved);
    navigate(homePath(language), { replace: true });
  };

  return (
    <form onSubmit={save} noValidate className="space-y-4">
      {email && <p className="break-words text-muted-foreground">{email}</p>}
      {/* Tells the password manager whose password this is. */}
      <input type="email" autoComplete="username" value={email ?? ""} readOnly hidden />
      <div className="space-y-2">
        <Label htmlFor="password">{a.newPassword}</Label>
        <Input id="password" type="password" autoComplete="new-password" value={password} onChange={(ev) => setPassword(ev.target.value)} className="rounded-xl" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="again">{a.confirmPassword}</Label>
        <Input id="again" type="password" autoComplete="new-password" value={again} aria-invalid={isDifferent} onChange={(ev) => setAgain(ev.target.value)} className="rounded-xl" />
        {isDifferent && <p className="text-sm text-destructive">{a.passwordMismatch}</p>}
      </div>
      <Button type="submit" variant="emerald" size="lg" className="w-full" disabled={busy}>{busy ? t.common.loading : a.savePassword}</Button>
    </form>
  );
};

export default Password;
