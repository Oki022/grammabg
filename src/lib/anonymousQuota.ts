import { FREE_TEXTS_PER_DAY, FREE_WORD_FILES_PER_DAY } from "@/lib/plans";

/** What a visitor without an account has left today. The server decides; this copy only fills the screen. */
export interface Quota {
  text: number;
  word: number;
  resetAt?: string;
}

const STORAGE_KEY = "anonRemaining";
const DAY = 24 * 60 * 60 * 1000;
const full = (): Quota => ({ text: FREE_TEXTS_PER_DAY, word: FREE_WORD_FILES_PER_DAY });

export const readQuota = (): Quota => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Quota | null;
    if (saved?.resetAt && new Date() < new Date(saved.resetAt)) return saved;
  } catch {
    // An unreadable value counts as a fresh day.
  }
  return full();
};

export const saveQuota = (quota: Quota): Quota => {
  const next = { ...quota, resetAt: quota.resetAt ?? readQuota().resetAt ?? new Date(Date.now() + DAY).toISOString() };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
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
