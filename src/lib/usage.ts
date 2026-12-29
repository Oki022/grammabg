import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { FREE_CHECKS_PER_DAY } from "@/lib/plans";

/** The free checks that are left today. The server decides; this copy only fills the screen. */
export interface Remaining {
  checks: number;
  resetAt: string;
}

export interface MyUsage extends Remaining {
  /** Pages corrected this month. Counted for Pro. */
  pages: number;
}

const STORAGE_KEY = "grammabg-checks";

const readSaved = (): number => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Remaining | null;
    if (saved && new Date() < new Date(saved.resetAt)) return saved.checks;
  } catch {
    // An unreadable value counts as a fresh day.
  }
  return FREE_CHECKS_PER_DAY;
};

export const loadMyUsage = async (): Promise<MyUsage | null> => {
  const { data, error } = await supabase.rpc("get_my_usage" as never);
  return error ? null : (data as MyUsage);
};

export const useChecks = () => {
  const { user, isPro } = useAuth();
  const [checks, setChecks] = useState(readSaved);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) { setChecks(readSaved()); return; }
    if (isPro) return;
    let stale = false;
    // The same account can be used on another device meanwhile, so whoever comes back sees the current number.
    const load = () => {
      if (document.visibilityState !== "visible") return;
      loadMyUsage().then((usage) => { if (!stale && usage) setChecks(usage.checks); });
    };
    setChecks(FREE_CHECKS_PER_DAY);
    load();
    document.addEventListener("visibilitychange", load);
    return () => { stale = true; document.removeEventListener("visibilitychange", load); };
  }, [userId, isPro]);

  const update = useCallback((remaining: Remaining | undefined) => {
    if (!remaining) return;
    setChecks(remaining.checks);
    if (!user) localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
  }, [user]);

  /** The server refused, so nothing is left, whatever the last answer said. */
  const usedUp = useCallback(() => setChecks(0), []);

  return { checks, update, usedUp };
};

/** Groups the requests of one browser. It must stay stable, or the server would count a visitor twice. */
export const getFingerprint = async (): Promise<string> => {
  const traits = [
    navigator.userAgent,
    navigator.language,
    `${screen.width}x${screen.height}`,
    screen.colorDepth,
    new Date().getTimezoneOffset(),
    navigator.hardwareConcurrency,
    navigator.platform,
  ].join("|");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(traits));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
};
