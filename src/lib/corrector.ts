import type { Language } from "@/i18n/languages";
import { supabase } from "@/integrations/supabase/client";
import { REQUEST_CHARS } from "@/lib/plans";
import type { Explanation } from "@/lib/received";
import { getFingerprint, type Remaining } from "@/lib/usage";
import { visitAction } from "@/lib/visit";

const FIX_TEXT_URL = "https://qpfrckcumebcvwljdxfw.supabase.co/functions/v1/fix-text";
const PARALLEL_REQUESTS = 3;
/** The server is cut off after 150 seconds without a word. Later than that no answer comes any more. */
const SILENCE_MS = 170_000;
/** An answer that breaks off after this long was too slow. Before that, the connection is to blame. */
const SLOW_MS = 100_000;

/** The free checks of the day, or the pages of the month, are used up. */
export class LimitError extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}
export class SignedOutError extends Error {}
export class NetworkError extends Error {}
/** The server did not manage the text in time. */
export class SlowError extends Error {}

type OnProgress = (share: number) => void;

interface Answer {
  /** How much of a file is done. Such lines come before the answer itself. */
  progress?: number;
  result?: string;
  fileResult?: string;
  explanation?: Explanation;
  error?: string;
  limitReason?: string;
  remaining?: Remaining;
  /** What the Bulgarian text says in the reader's language. It arrives after the rest, or is null when it failed. */
  readBack?: Promise<string | null>;
}

/**
 * The server sends one line of JSON, and a second one when it also translates the text back.
 * For a file it first says, line by line, how much is done.
 */
const readAnswer = async (res: Response, onProgress: OnProgress): Promise<Answer> => {
  if (!res.body || !res.headers.get("Content-Type")?.includes("ndjson")) return res.json().catch(() => ({}));
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let text = "";
  const readLine = async () => {
    while (!text.includes("\n")) {
      const { value, done } = await reader.read();
      if (done) break;
      text += value;
    }
    const [line] = text.split("\n", 1);
    text = text.slice(line.length + 1);
    return JSON.parse(line);
  };
  let answer: Answer = await readLine();
  while (typeof answer.progress === "number") {
    onProgress(answer.progress);
    answer = await readLine();
  }
  return { ...answer, readBack: readLine().then(({ readBack }) => readBack || null).catch(() => null) };
};

const request = async (body: Record<string, unknown>, onProgress?: OnProgress): Promise<Answer> => {
  const { data: { session } } = await supabase.auth.getSession();
  const started = Date.now();
  const failed = () => (navigator.onLine && Date.now() - started > SLOW_MS ? new SlowError() : new NetworkError());
  const abort = new AbortController();
  let silence = 0;
  const heard = () => {
    window.clearTimeout(silence);
    silence = window.setTimeout(() => abort.abort(), SILENCE_MS);
  };
  heard();
  let res: Response;
  let data: Answer;
  try {
    res = await fetch(FIX_TEXT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
      },
      body: JSON.stringify({ ...body, tone: "standard", fingerprint: await getFingerprint() }),
      signal: abort.signal,
    });
    data = await readAnswer(res, (share) => {
      heard();
      onProgress?.(share);
    });
  } catch {
    throw failed();
  } finally {
    window.clearTimeout(silence);
  }
  if (res.status === 504 || res.status === 546) throw new SlowError();
  if (res.status === 429 || data.limitReason) throw new LimitError(data.limitReason ?? "daily");
  if (res.status === 401 || res.status === 403) throw new SignedOutError();
  if (!res.ok || data.error) throw new Error(data.error ?? `Status ${res.status}`);
  return data;
};

const ask = async (body: Record<string, unknown>, onProgress?: OnProgress): Promise<Answer> => {
  try {
    const answer = await request(body, onProgress);
    visitAction("explainIn" in body ? "letter" : "text" in body ? "text" : "document");
    return answer;
  } catch (error) {
    visitAction(error instanceof LimitError ? "limit" : "failed");
    throw error;
  }
};

export const correctText = async (text: string, readBackIn?: Language) => {
  const { result, remaining, readBack } = await ask({ text, readBackIn });
  if (typeof result !== "string") throw new Error("Empty answer");
  return { text: result.replace(/\r\n/g, "\n").trim(), remaining, readBack };
};

/** What a Bulgarian letter wants from the person who received it. */
export const explainLetter = async (text: string, explainIn: Language) => {
  const { explanation, remaining } = await ask({ text, explainIn });
  if (!explanation) throw new Error("Empty answer");
  return { explanation, remaining };
};

const hasWords = (text: string) => /\p{L}{2}/u.test(text);

const toBase64 = (bytes: Uint8Array) => {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
};

interface Piece {
  text: string;
  /** Its paragraph in the document. */
  block: number;
}

const splitIntoRequests = (pieces: Piece[]): Piece[][] => {
  const requests: Piece[][] = [];
  let size = Infinity;
  for (const piece of pieces) {
    if (size + piece.text.length > REQUEST_CHARS) {
      requests.push([]);
      size = 0;
    }
    requests[requests.length - 1].push(piece);
    size += piece.text.length;
  }
  return requests;
};

const correctPieces = async (pieces: Piece[], onProgress: OnProgress) => {
  const { createDocx, WordFile } = await import("@/lib/document/docx");
  const plain = await createDocx(pieces.map(({ text }) => text));
  const { fileResult, remaining } = await ask({ fileBase64: toBase64(plain), fileName: "document.docx", isFile: true, withProgress: true }, onProgress);
  if (!fileResult) throw new Error("Empty answer");
  const answer = await WordFile.open(Uint8Array.from(atob(fileResult), (c) => c.charCodeAt(0)));
  if (answer.blocks.length !== pieces.length) throw new Error("The answer does not match the document");
  return { texts: answer.blocks, remaining };
};

export interface BlocksResult {
  /** The corrected paragraphs. Undefined where nothing was checked. */
  corrected: (string | undefined)[];
  /** Whether every paragraph that was meant to be checked came back. */
  complete: boolean;
  /** Why the rest did not come back. */
  failure?: unknown;
  remaining?: Remaining;
}

/**
 * Corrects the paragraphs of a document. Only their text is sent, packed as a plain file without formatting;
 * the user's own file, with its pictures and signatures, stays in the browser.
 */
/** The paragraphs that are sent when only so many letters are allowed. */
export const piecesWithin = (blocks: string[], maxChars: number) => {
  let budget = maxChars;
  return blocks.map((text, block) => ({ text, block })).filter(({ text }) => {
    // What does not fit ends the checked part, so that no gaps are left in the middle.
    if (budget < text.length) budget = 0;
    if (!hasWords(text) || !budget || text.length > REQUEST_CHARS) return false;
    budget -= text.length;
    return true;
  });
};

export const correctBlocks = async (
  blocks: string[],
  { maxChars = Infinity, onProgress }: { maxChars?: number; onProgress?: OnProgress } = {},
): Promise<BlocksResult> => {
  const pieces = piecesWithin(blocks, maxChars);

  const corrected: (string | undefined)[] = blocks.map(() => undefined);
  const requests = splitIntoRequests(pieces);
  let remaining: Remaining | undefined;
  let next = 0;
  let done = 0;
  let failure: unknown;
  const sizes = requests.map((own) => own.reduce((sum, { text }) => sum + text.length, 0));
  const total = sizes.reduce((sum, size) => sum + size, 0);
  const shares = requests.map(() => 0);
  const report = (request: number, share: number) => {
    shares[request] = share;
    onProgress?.(shares.reduce((sum, part, i) => sum + part * sizes[i], 0) / total);
  };
  const work = async () => {
    while (next < requests.length && !failure) {
      const request = next++;
      const own = requests[request];
      try {
        const answer = await correctPieces(own, (share) => report(request, share));
        own.forEach(({ block }, i) => { corrected[block] = answer.texts[i]; });
        remaining = answer.remaining ?? remaining;
        done++;
        report(request, 1);
      } catch (error) {
        failure = error;
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_REQUESTS }, work));
  // What was already corrected is worth more to the user than an error message.
  if (failure && !done) throw failure;
  return { corrected, complete: !failure && !blocks.some((text) => text.length > REQUEST_CHARS), failure, remaining };
};
