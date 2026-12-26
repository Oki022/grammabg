/// <reference types="chrome" />
import type { Remaining } from "@/lib/usage";

/** The only place that talks to the server. It runs in the extension, never in the page the user visits. */

declare const SUPABASE_URL: string;
declare const SUPABASE_KEY: string;

export type Failure = "limit" | "network" | "signedOut" | "generic";
export type Answer = { text: string; remaining?: Remaining } | { failure: Failure; reason?: string };

interface Session {
  access: string;
  refresh: string;
  /** Seconds since 1970. */
  expires: number;
  email: string;
}

const read = async <T>(key: string) => (await chrome.storage.local.get(key))[key] as T | undefined;

const askAuth = async (grant: "password" | "refresh_token", body: Record<string, string>): Promise<Session | null> => {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=${grant}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY },
    body: JSON.stringify(body),
  });
  if (!res.ok) return null;
  const data = await res.json();
  const session: Session = { access: data.access_token, refresh: data.refresh_token, expires: data.expires_at, email: data.user?.email ?? "" };
  await chrome.storage.local.set({ session });
  return session;
};

export const signIn = async (email: string, password: string) => !!(await askAuth("password", { email, password }));
export const signOut = () => chrome.storage.local.remove("session");
export const readEmail = async () => (await read<Session>("session"))?.email;

const freshSession = async (): Promise<Session | null> => {
  const session = await read<Session>("session");
  if (!session || session.expires > Date.now() / 1000 + 60) return session ?? null;
  const renewed = await askAuth("refresh_token", { refresh_token: session.refresh });
  if (!renewed) await signOut();
  return renewed;
};

/** A random number of this installation. The server counts the free checks with it. */
const getInstallation = async () => {
  const saved = await read<string>("installation");
  if (saved) return saved;
  const installation = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  await chrome.storage.local.set({ installation });
  return installation;
};

export const correct = async (text: string): Promise<Answer> => {
  try {
    const session = await freshSession();
    const res = await fetch(`${SUPABASE_URL}/functions/v1/fix-text`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(session ? { Authorization: `Bearer ${session.access}` } : {}) },
      body: JSON.stringify({ text, tone: "standard", fingerprint: await getInstallation() }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 429 || data.limitReason) return { failure: "limit", reason: data.limitReason ?? "daily" };
    if (res.status === 401 || res.status === 403) return { failure: "signedOut" };
    if (!res.ok || typeof data.result !== "string") return { failure: "generic" };
    return { text: data.result.replace(/\r\n/g, "\n").trim(), remaining: data.remaining };
  } catch {
    return { failure: "network" };
  }
};
