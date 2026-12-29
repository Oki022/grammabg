import { FileText, MailOpen, Type, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Texts } from "@/i18n/texts/bg";
import type { CheckedExplanation } from "@/lib/received";
import type { ScamSign } from "@/lib/scam";

export type HistoryKind = "text" | "document" | "letter";

/** An explained letter, as it was shown. */
export interface SavedLetter {
  letter: string;
  explanation: CheckedExplanation;
  isScan: boolean;
  signs: ScamSign[];
}

/** Earlier corrections. They are free for everyone: in the account when there is one, otherwise in this browser. */
export interface HistoryItem {
  id: string;
  createdAt: string;
  kind: HistoryKind;
  /** The name of the document or the sender of the letter. Only the text is kept, never the file. */
  title?: string;
  original: string;
  corrected: string;
  /** Stored in the account, not in this browser. */
  inAccount?: boolean;
  /** Received letters stay in this browser, also for signed-in users. */
  letter?: SavedLetter;
  /** Who saved a letter while signed in. Nobody else sees it on a shared computer. */
  owner?: string;
}

const STORAGE_KEY = "grammabg-history";
const OFF_KEY = "grammabg-history-off";
export const MAX_ITEMS = 30;
const MAX_CHARS = 60_000;

export const isHistoryOn = () => localStorage.getItem(OFF_KEY) === null;
export const setHistoryOn = (on: boolean) => {
  if (on) localStorage.removeItem(OFF_KEY);
  else localStorage.setItem(OFF_KEY, "1");
};

/** How an item is called in the lists. */
export const describeItem = ({ kind, title }: HistoryItem, t: Texts): { Icon: LucideIcon; label: string } => {
  if (kind === "letter") return { Icon: MailOpen, label: t.received.tab };
  if (kind === "text") return { Icon: Type, label: t.editor.tabText };
  const ending = /\.([a-z]+)$/i.exec(title ?? "")?.[1].toUpperCase();
  return { Icon: FileText, label: !ending || ending === "DOCX" ? "Word" : ending };
};

const readDevice = (): HistoryItem[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    // Items from before the kinds existed: only documents had a title.
    return Array.isArray(saved) ? saved.map((item) => ({ ...item, kind: item.kind ?? (item.title ? "document" : "text") })) : [];
  } catch {
    return [];
  }
};

const saveOnDevice = (item: HistoryItem) => {
  let items = [item, ...readDevice()].slice(0, MAX_ITEMS);
  // A full storage drops the oldest texts first.
  while (items.length) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
      return;
    } catch {
      items = items.slice(0, -1);
    }
  }
};

const isOwn = (item: HistoryItem, userId?: string) => !item.owner || item.owner === userId;
const newItem = () => ({ id: crypto.randomUUID(), createdAt: new Date().toISOString() });

// The table is older than the generated types.
const table = () => supabase.from("history" as never) as any; // eslint-disable-line @typescript-eslint/no-explicit-any

export const saveToHistory = async (entry: { kind: "text" | "document"; title?: string; original: string; corrected: string }, userId?: string) => {
  if (!isHistoryOn() || entry.original.length > MAX_CHARS) return;
  if (userId) {
    const { error } = await table().insert({
      user_id: userId, original_text: entry.original, fixed_text: entry.corrected, tone: "Standard", kind: entry.kind, title: entry.title ?? null,
    });
    if (!error) return;
  }
  saveOnDevice({ ...entry, ...newItem() });
};

export const saveLetter = (saved: SavedLetter, userId?: string) => {
  if (!isHistoryOn() || saved.letter.length > MAX_CHARS) return;
  const { from, about } = saved.explanation;
  saveOnDevice({ ...newItem(), kind: "letter", title: from?.text ?? about, original: saved.letter, corrected: saved.letter, letter: saved, owner: userId });
};

export const loadHistory = async (userId?: string, limit = MAX_ITEMS): Promise<HistoryItem[]> => {
  const device = readDevice().filter((item) => isOwn(item, userId));
  if (!userId) return device;
  const { data } = await table().select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(limit);
  const account = ((data ?? []) as Record<string, string | null>[]).map((row): HistoryItem => ({
    id: String(row.id), createdAt: row.created_at!, original: row.original_text!, corrected: row.fixed_text!,
    kind: row.kind === "document" ? "document" : "text", title: row.title ?? undefined, inAccount: true,
  }));
  return [...account, ...device].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
};

export const deleteFromHistory = async (item: HistoryItem, userId?: string) => {
  if (item.inAccount) {
    // A refused deletion is no error for the database, it only deletes nothing.
    const { data, error } = await table().delete().eq("id", item.id).eq("user_id", userId).select("id");
    if (error || !data?.length) throw error ?? new Error("Nothing was deleted");
    return;
  }
  const rest = readDevice().filter(({ id }) => id !== item.id);
  if (rest.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
  else localStorage.removeItem(STORAGE_KEY);
};

export const clearHistory = async (userId?: string) => {
  const others = readDevice().filter((item) => !isOwn(item, userId));
  if (others.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(others));
  else localStorage.removeItem(STORAGE_KEY);
  if (!userId) return;
  const { error } = await table().delete().eq("user_id", userId);
  if (error) throw error;
};
