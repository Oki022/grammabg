import { SITUATION_IDS } from "@/content/situations";
import { supabase } from "@/integrations/supabase/client";

/** What the owner's page knows about the visits. The database gives it to the owner only. */
export interface Visit {
  id: string;
  started_at: string;
  seconds: number;
  device: string | null;
  language: string | null;
  source: string | null;
  steps: { at: number; what: string }[];
}

export interface Account {
  email: string;
  created_at: string;
  plan: string;
  /** A day like "2026-12-30". */
  last_check: string | null;
  checks: number;
}

/** What one kind of work cost on one day. "refused" and "failed" only have a number of checks. */
export interface Spending {
  day: string;
  kind: string;
  checks: number;
  input_tokens: number;
  output_tokens: number;
  /** Dollars. */
  cost: number;
}

export interface Report {
  visits: Visit[];
  accounts: Account[];
  spending: Spending[];
  /** The first day that was counted. */
  spending_since: string | null;
  today: Today;
}

/** The highest numbers of today, next to the limits that use_check and limit_new_accounts set in the database. */
export interface Today { site: number; address: number; accounts: number }
export const LIMITS: Today = { site: 1000, address: 40, accounts: 5 };
/** From here on a number deserves a look. A person alone does not get there. */
export const UNUSUAL: Today = { site: 300, address: 30, accounts: 4 };

export const COST_KINDS = ["text", "document", "letter", "translation"] as const;
export const sumOf = (rows: Spending[], what: "checks" | "input_tokens" | "output_tokens" | "cost") => rows.reduce((sum, row) => sum + Number(row[what]), 0);

export const loadReport = async (days: number): Promise<Report | "refused" | "failed"> => {
  // The database types were generated before this function existed.
  const rpc = supabase.rpc.bind(supabase) as unknown as (name: string, args: object) => PromiseLike<{ data: unknown; error: { code?: string } | null }>;
  const { data, error } = await rpc("owner_report", { p_days: days });
  if (error) return error.code === "42501" ? "refused" : "failed";
  return data as Report;
};

/** A day of the site starts at midnight in Bulgaria, wherever the owner is. */
export const TIME_ZONE = "Europe/Sofia";
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });
const hourFormat = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", hourCycle: "h23" });
export const dayOf = (date: string | number | Date) => dayFormat.format(new Date(date));

/** The columns of the picture: the hours of today, or the days of a longer time. */
export const columnsOf = (days: number, now = new Date()) => {
  if (days === 1) return Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"));
  const today = Date.parse(`${dayOf(now)}T12:00:00Z`);
  return Array.from({ length: days }, (_, i) => new Date(today - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10));
};
export const columnOf = (visit: Visit, days: number) => (days === 1 ? hourFormat.format(new Date(visit.started_at)) : dayOf(visit.started_at));

const did = (visit: Visit, ...actions: string[]) => visit.steps.some(({ what }) => actions.includes(what));
export const tookResult = (visit: Visit) => did(visit, "copy", "download");
export const isReady = (what: string) => what.startsWith("ready-");
/** A ready letter needs no check. The work is done when it was taken. */
export const worked = (visit: Visit) => did(visit, "text", "document", "letter") || (visit.steps.some(({ what }) => isReady(what)) && tookResult(visit));
/** In how many visits each ready letter was used, the most used first. */
export const readyLetters = (visits: Visit[]) =>
  SITUATION_IDS.map((id) => ({ id, count: visits.filter((visit) => did(visit, `ready-${id}`)).length })).filter(({ count }) => count > 0).sort((x, y) => y.count - x.count);

export type Look = "good" | "plain" | "bad";
/** Somebody who got an error first and their result later left with their result. */
export const lookOf = (visit: Visit): Look =>
  worked(visit) || visit.steps.some(({ what }) => !what.startsWith("/") && what !== "failed" && what !== "limit") ? "good" : did(visit, "failed", "limit") ? "bad" : "plain";

const KNOWN_SOURCES: [RegExp, string][] = [
  [/facebook|fb\.(com|me)$/, "Facebook"], [/instagram/, "Instagram"], [/(^|\.)google\./, "Google"], [/bing\.com$/, "Bing"], [/chatgpt|openai/, "ChatGPT"],
  [/youtube|youtu\.be/, "YouTube"], [/^t\.me$|telegram/, "Telegram"], [/viber/, "Viber"], [/whatsapp/, "WhatsApp"],
];
export const sourceName = (source: string) => KNOWN_SOURCES.find(([pattern]) => pattern.test(source))?.[1] ?? source;
