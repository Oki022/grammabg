import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

type AuthContextValue = {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signOut: () => Promise<void>;
  isPro: boolean;
  refreshUser: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Set up listener FIRST
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setUser(newSession?.user ?? null);
    });

    // THEN check existing session
    supabase.auth.getSession().then(({ data: { session: existing } }) => {
      setSession(existing);
      setUser(existing?.user ?? null);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  // The stored sign-in knows the plan of an hour ago. A subscription can end or begin outside this tab,
  // so the account is asked when the page opens and when somebody comes back to it.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    let asked = 0;
    const check = async () => {
      if (document.visibilityState !== "visible" || Date.now() - asked < 60_000) return;
      asked = Date.now();
      const [{ data: now }, { data: stored }] = await Promise.all([supabase.auth.getUser(), supabase.auth.getSession()]);
      const planOf = (someone?: User | null) => `${someone?.app_metadata?.plan} ${someone?.app_metadata?.canceling} ${someone?.app_metadata?.stripe_period_end} ${someone?.app_metadata?.is_owner}`;
      // A new sign-in token brings the change to every tab.
      if (now.user && stored.session && planOf(now.user) !== planOf(stored.session.user)) await supabase.auth.refreshSession();
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [userId]);

const signOut = async () => {
    await supabase.auth.signOut();
  };

  const refreshUser = async () => {
    const { data } = await supabase.auth.refreshSession();
    if (data.user) setUser(data.user);
    if (data.session) setSession(data.session);
  };

  const isPro = 
  user?.app_metadata?.plan === "pro" ||
  user?.app_metadata?.plan === "yearly";

  return (
    <AuthContext.Provider value={{ user, session, loading, signOut, isPro, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};