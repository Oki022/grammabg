import { supabase } from "@/integrations/supabase/client";

/** Earlier corrections. They are free for everyone: in the account when there is one, otherwise in this browser. */
export interface HistoryItem {
  id: string;
  createdAt: string;
  /** The name of the document. Only its text is kept, never the file. */
  title?: string;
  original: string;
  corrected: string;
}

const STORAGE_KEY = "grammabg-history";
const OFF_KEY = "grammabg-history-off";
const MAX_ITEMS = 30;
const MAX_CHARS = 60_000;

export const isHistoryOn = () => localStorage.getItem(OFF_KEY) === null;
export const setHistoryOn = (on: boolean) => {
  if (on) localStorage.removeItem(OFF_KEY);
  else localStorage.setItem(OFF_KEY, "1");
};

const readDevice = (): HistoryItem[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(saved) ? saved : [];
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

// The table is older than the generated types.
const table = () => supabase.from("history" as never) as any; // eslint-disable-line @typescript-eslint/no-explicit-any

export const saveToHistory = async (entry: Pick<HistoryItem, "title" | "original" | "corrected">, userId?: string) => {
  if (!isHistoryOn() || entry.original.length > MAX_CHARS) return;
  if (userId) {
    const { error } = await table().insert({
      user_id: userId, original_text: entry.original, fixed_text: entry.corrected, tone: "Standard",
    });
    if (!error) return;
  }
  saveOnDevice({ ...entry, id: crypto.randomUUID(), createdAt: new Date().toISOString() });
};

export const loadHistory = async (userId?: string): Promise<HistoryItem[]> => {
  const device = readDevice();
  if (!userId) return device;
  const { data } = await table().select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(MAX_ITEMS);
  const account = ((data ?? []) as Record<string, string>[]).map((row) => ({
    id: String(row.id), createdAt: row.created_at, original: row.original_text, corrected: row.fixed_text,
  }));
  return [...account, ...device].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, MAX_ITEMS);
};

export const clearHistory = async (userId?: string) => {
  localStorage.removeItem(STORAGE_KEY);
  if (!userId) return;
  const { error } = await table().delete().eq("user_id", userId);
  if (error) throw error;
};
