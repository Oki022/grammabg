import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";

/** Pro users enter their account here: the pane does not share the sign-in of the browser. */
const SignIn = ({ onClose }: { onClose: () => void }) => {
  const { t } = useLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [failed, setFailed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setIsBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setIsBusy(false);
    setFailed(!!error);
    if (!error) onClose();
  };

  return (
    <form onSubmit={submit} className="space-y-2 rounded-xl border border-border bg-card p-3">
      <p className="text-sm text-muted-foreground">{t.word.signInWhy}</p>
      <Input type="email" required autoComplete="username" aria-label={t.labels.email} placeholder={t.labels.email} value={email} onChange={(event) => setEmail(event.target.value)} />
      <Input type="password" required autoComplete="current-password" aria-label={t.labels.password} placeholder={t.labels.password} value={password} onChange={(event) => setPassword(event.target.value)} />
      {failed && <p role="alert" className="text-sm text-destructive">{t.word.signInFailed}</p>}
      <Button type="submit" variant="emerald" size="sm" className="w-full" disabled={isBusy}>{t.nav.login}</Button>
      <p className="text-xs text-muted-foreground">{t.word.signInGoogle}</p>
    </form>
  );
};

export default SignIn;
