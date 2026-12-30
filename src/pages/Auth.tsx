import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { z } from "zod";
import { toast } from "sonner";
import { visitAction } from "@/lib/visit";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import Logo from "@/components/Logo";
import LanguageSwitcher from "@/components/LanguageSwitcher";
 
// The messages are keys of t.errors, so that they appear in the chosen language.
const emailSchema = z.string().trim().email("invalidEmail").max(255, "invalidEmail");
const passwordSchema = z.string().min(6, "passwordTooShort").max(100);
const nameSchema = z.string().trim().min(1, "nameRequired").max(80);
 
type Props = { mode: "signin" | "signup" };
 
const Auth = ({ mode }: Props) => {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const { t } = useLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
 
  const passwordMismatch =
    mode === "signup" && confirmPassword.length > 0 && password !== confirmPassword;
 
  useEffect(() => {
    if (!loading && user) navigate("/", { replace: true });
  }, [user, loading, navigate]);
 
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const validEmail = emailSchema.parse(email);
      const validPassword = passwordSchema.parse(password);
 
      if (mode === "signup" && password !== confirmPassword) {
        toast.error(t.auth.passwordMismatch);
        return;
      }
 
      setSubmitting(true);
      if (mode === "signup") {
        const validName = nameSchema.parse(name);
        const { error } = await supabase.auth.signUp({
          email: validEmail,
          password: validPassword,
          options: {
            emailRedirectTo: `${window.location.origin}/`,
            data: { display_name: validName },
          },
        });
        if (error) throw error;
        visitAction("register");
        toast.success(t.auth.accountCreated);
        navigate("/", { replace: true });
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: validEmail,
          password: validPassword,
        });
        if (error) throw error;
        toast.success(t.auth.welcomeBack);
        navigate("/", { replace: true });
      }
    } catch (err: any) {
      if (err instanceof z.ZodError) {
        toast.error(t.errors[err.issues[0].message as keyof typeof t.errors] ?? t.errors.generic);
      } else {
        const msg = err.message ?? "";
        if (msg.toLowerCase().includes("invalid login")) {
          toast.error(t.auth.invalidLogin);
        } else if (msg.toLowerCase().includes("already registered") || msg.toLowerCase().includes("already exists")) {
          toast.error(t.auth.alreadyRegistered);
        } else if (msg.includes("too_many_accounts")) {
          toast.error(t.errors.tooManyAccounts);
        } else if (err.status === 429) {
          toast.error(t.auth.tooMany);
        } else {
          toast.error(t.errors.generic);
        }
      }
    } finally {
      setSubmitting(false);
    }
  };
 
  const handleGoogle = async () => {
    setSubmitting(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
      redirectTo: `${window.location.origin}/`,
      queryParams: { prompt: 'select_account' },
    },
    });
    if (error) {
      toast.error(t.errors.generic);
      setSubmitting(false);
    }
  };
 
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background px-4 py-12">
      <div className="mb-8">
        <Logo />
      </div>
      <LanguageSwitcher className="mb-4" />
 
      <Card className="w-full max-w-md p-8 border-border/60 bg-card rounded-2xl shadow-card-premium">
        <h1 className="text-2xl font-bold tracking-tight mb-2">
          {mode === "signin" ? t.auth.welcomeBackTitle : t.auth.createAccount}
        </h1>
        <p className="text-sm text-muted-foreground mb-6">
          {mode === "signin" ? t.auth.signinSubtitle : t.auth.signupSubtitle}
        </p>
 
        <Button
          type="button"
          variant="outline"
          className="w-full mb-4 rounded-xl"
          onClick={handleGoogle}
          disabled={submitting}
        >
          <svg className="h-4 w-4" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.3-.4-3.5z"/>
            <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16 19 13 24 13c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
            <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
            <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.1 5.6l6.2 5.2C41.4 35.6 44 30.2 44 24c0-1.3-.1-2.3-.4-3.5z"/>
          </svg>
          {t.auth.continueWithGoogle}
        </Button>
 
        <div className="relative my-4">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t border-border/60" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-card px-2 text-muted-foreground">{t.auth.or}</span>
          </div>
        </div>
 
        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "signup" && (
            <div className="space-y-2">
              <Label htmlFor="name">{t.labels.name}</Label>
              <Input
                id="name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="rounded-xl"
              />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="email">{t.labels.email}</Label>
            <Input
              id="email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="rounded-xl"
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-3">
              <Label htmlFor="password">{t.labels.password}</Label>
              {mode === "signin" && <Link to="/forgot-password" className="text-sm font-medium text-primary hover:underline">{t.auth.forgot}</Link>}
            </div>
            <Input
              id="password"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="rounded-xl"
            />
          </div>
 
          {mode === "signup" && (
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">{t.auth.confirmPassword}</Label>
              <Input
                id="confirmPassword"
                type="password"
                placeholder="••••••••"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                aria-invalid={passwordMismatch}
                className={`rounded-xl ${passwordMismatch ? "border-destructive focus-visible:ring-destructive" : ""}`}
              />
              {passwordMismatch && (
                <p className="text-sm text-destructive">{t.auth.passwordMismatch}</p>
              )}
            </div>
          )}
 
          <Button
            type="submit"
            variant="emerald"
            size="lg"
            className="w-full"
            disabled={submitting || passwordMismatch}
          >
            {submitting ? t.common.loading : mode === "signin" ? t.auth.signIn : t.auth.createAccountBtn}
          </Button>
        </form>
 
        <p className="mt-6 text-sm text-center text-muted-foreground">
          {mode === "signin" ? t.auth.noAccount : t.auth.haveAccount}{" "}
          <Link
            to={mode === "signin" ? "/register" : "/login"}
            className="text-primary font-medium hover:underline"
          >
            {mode === "signin" ? t.nav.signup : t.auth.signIn}
          </Link>
        </p>
      </Card>
    </div>
  );
};
 
export default Auth;