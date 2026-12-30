import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import JSZip from "https://esm.sh/jszip"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { explainIn as explainInLanguage, explainPrompt, letterToExplain } from './explain.ts'
import { MODEL, paragraphsRequest, readBackPrompt, readJson, textRequest, type ModelRequest } from './prompts.ts'
import { spendingOf, type Kind } from './spending.ts'
import { addressOf } from '../_shared/address.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// One request holds at most 10 pages of 1800 characters. The site sends longer documents in parts.
const MAX_CHARS = 18_000;
const CHUNK_PARAGRAPHS = 30;
const CHUNK_CHARS = 4_000;
const PARALLEL_CALLS = 5;

// The languages of the site, for people who cannot read the Bulgarian text they are about to send.
const READER_LANGUAGES = new Map(Object.entries({
  en: 'English', tr: 'Turkish', ru: 'Russian', uk: 'Ukrainian', de: 'German', ar: 'Modern Standard Arabic', zh: 'Simplified Chinese',
}));

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function unescapeXml(s: string): string {
  return s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

// Mistakes the caller can do something about. Anything else is reported without details.
class RequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

// Asks the model once and gives back the JSON it answered with.
type AskModel = (request: ModelRequest, kind?: Kind) => Promise<any>;

async function askModel({ system, content }: ModelRequest, apiKey: string, onUsage: (usage: unknown) => void): Promise<any> {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      response_format: { type: "json_object" },
      messages: [{ role: 'system', content: system }, { role: 'user', content }],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI error: ${res.status} — ${await res.text()}`);
  const reply = await res.json();
  // An answer that cannot be read has been paid for too.
  onUsage(reply.usage);
  return readJson(reply.choices?.[0]?.message?.content ?? "");
}

// The answer has to hold exactly one paragraph for each one sent. With one missing, every
// later paragraph would land in the wrong place, so a wrong answer is asked again in halves.
async function correctChunk(texts: string[], ask: AskModel): Promise<string[]> {
  let answer: unknown;
  try {
    answer = (await ask(paragraphsRequest(texts))).paragraphs;
  } catch (error) {
    // Only an unreadable answer is worth a second try with less text.
    if (!(error instanceof SyntaxError)) throw error;
  }
  if (Array.isArray(answer) && answer.length === texts.length && answer.every((p) => typeof p?.corrected === 'string')) {
    return answer.map((p) => p.corrected);
  }
  if (texts.length === 1) return texts;
  const half = Math.ceil(texts.length / 2);
  const halves = await Promise.all([correctChunk(texts.slice(0, half), ask), correctChunk(texts.slice(half), ask)]);
  return halves.flat();
}

type OnProgress = (share: number) => void;

async function correctParagraphs(texts: string[], ask: AskModel, onProgress?: OnProgress): Promise<string[]> {
  const chunks: string[][] = [];
  let chars = Infinity;
  for (const text of texts) {
    if (chars + text.length > CHUNK_CHARS || chunks[chunks.length - 1].length >= CHUNK_PARAGRAPHS) {
      chunks.push([]);
      chars = 0;
    }
    chunks[chunks.length - 1].push(text);
    chars += text.length;
  }
  const results: string[][] = new Array(chunks.length);
  let next = 0;
  let done = 0;
  await Promise.all(Array.from({ length: PARALLEL_CALLS }, async () => {
    while (next < chunks.length) {
      const i = next++;
      results[i] = await correctChunk(chunks[i], ask);
      onProgress?.(++done / chunks.length);
    }
  }));
  return results.flat();
}

interface NodeInfo {
  full: string; open: string; rawText: string; text: string; close: string;
  paraIndex: number; nodeIndex: number;
}

async function correctDocx(docXml: string, ask: AskModel, onProgress?: OnProgress): Promise<string> {
  const allNodes: NodeInfo[] = [];
  const PARA_REGEX = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
  let paraIdx = 0;
  let nodeGlobalIdx = 0;
  const paragraphs: { paraText: string; nodes: NodeInfo[] }[] = [];

  let pMatch: RegExpExecArray | null;
  while ((pMatch = PARA_REGEX.exec(docXml)) !== null) {
    const paraXml = pMatch[0];
    const paraNodes: NodeInfo[] = [];
    const localRegex = /(<w:t(?:[^>]*)>)([^<]*?)(<\/w:t>)/g;
    let nMatch: RegExpExecArray | null;
    while ((nMatch = localRegex.exec(paraXml)) !== null) {
      const info: NodeInfo = {
        full: nMatch[0], open: nMatch[1], rawText: nMatch[2],
        text: unescapeXml(nMatch[2]), close: nMatch[3],
        paraIndex: paraIdx, nodeIndex: nodeGlobalIdx++,
      };
      paraNodes.push(info);
      allNodes.push(info);
    }
    const paraText = paraNodes.map(n => n.text).join("");
    paragraphs.push({ paraText, nodes: paraNodes });
    paraIdx++;
  }

  // Empty paragraphs are not worth a place in the request.
  const filled = paragraphs.filter((p) => p.paraText.trim());
  const answers = await correctParagraphs(filled.map((p) => p.paraText), ask, onProgress);
  const correctedTexts = new Map(filled.map((p, i) => [p, answers[i]]));

  const nodeReplacements = new Map<number, string>();
  for (let i = 0; i < paragraphs.length; i++) {
    const para = paragraphs[i];
    const rawCorrected = correctedTexts.get(para) ?? para.paraText;
    const leadingSpace = para.paraText.match(/^(\s*)/)?.[1] ?? '';
    const trailingSpace = para.paraText.match(/(\s*)$/)?.[1] ?? '';
    const corrected = leadingSpace + rawCorrected.trim() + trailingSpace;
    const nodes = para.nodes;
    if (nodes.length === 0) continue;
    if (nodes.length === 1) { nodeReplacements.set(nodes[0].nodeIndex, corrected); continue; }
    const origTotal = para.paraText.length;
    if (origTotal === 0) { nodeReplacements.set(nodes[nodes.length - 1].nodeIndex, corrected); continue; }
    let cursor = 0;
    const corrLen = corrected.length;
    for (let k = 0; k < nodes.length; k++) {
      const isLast = k === nodes.length - 1;
      if (isLast) {
        nodeReplacements.set(nodes[k].nodeIndex, corrected.slice(cursor));
      } else {
        const proportion = nodes[k].text.length / origTotal;
        let target = cursor + Math.round(proportion * corrLen);
        target = Math.max(cursor, Math.min(target, corrLen));
        const win = 10;
        let snap = target;
        for (let d = 1; d <= win; d++) {
          if (target + d <= corrLen && /\s/.test(corrected[target + d - 1] ?? "")) { snap = target + d; break; }
          if (target - d > cursor && /\s/.test(corrected[target - d - 1] ?? "")) { snap = target - d; break; }
        }
        nodeReplacements.set(nodes[k].nodeIndex, corrected.slice(cursor, snap));
        cursor = snap;
      }
    }
  }

  const MARKER = "__GM_";
  let workXml = docXml;
  for (const node of allNodes) workXml = workXml.replace(node.full, () => `${MARKER}${node.nodeIndex}__`);
  for (const node of allNodes) {
    const marker = `${MARKER}${node.nodeIndex}__`;
    const newText = nodeReplacements.has(node.nodeIndex) ? nodeReplacements.get(node.nodeIndex)! : node.text;
    const newOpen = node.open.includes('xml:space') ? node.open : node.open.replace('<w:t', '<w:t xml:space="preserve"');
    workXml = workXml.replace(marker, () => `${newOpen}${escapeXml(newText)}${node.close}`);
  }
  return workXml;
}

function extractPreviewText(xml: string): string {
  const paraRegex = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
  const lines: string[] = [];
  let pm: RegExpExecArray | null;
  while ((pm = paraRegex.exec(xml)) !== null) {
    let line = "";
    const runRegex = /(<w:t(?:[^>]*)>)([^<]*?)(<\/w:t>)/g;
    let rm: RegExpExecArray | null;
    while ((rm = runRegex.exec(pm[0])) !== null) line += unescapeXml(rm[2]);
    if (line.trim()) lines.push(line);
  }
  return lines.join("\n");
}

async function correctText(text: string, ask: AskModel): Promise<string> {
  const { finalText } = await ask(textRequest(text));
  if (typeof finalText !== "string") throw new Error('Missing finalText');
  return finalText;
}

// Long texts are translated in parts, always cut between two lines.
async function readBack(text: string, language: string, ask: AskModel): Promise<string> {
  const parts: string[] = [];
  for (const line of text.split('\n')) {
    const last = parts.length - 1;
    if (last >= 0 && parts[last].length + line.length < CHUNK_CHARS) parts[last] += `\n${line}`;
    else parts.push(line);
  }
  const translated = await Promise.all(parts.map(async (part) => {
    if (!part.trim()) return part;
    const { translation } = await ask({ system: readBackPrompt(language), content: part }, 'translation');
    if (typeof translation !== 'string') throw new Error('Missing translation');
    return translation;
  }));
  return translated.join('\n');
}

// An answer that is sent line by line, each line one piece of JSON.
const answerInLines = (write: (send: (line: unknown) => void) => Promise<void>) => {
  const encoder = new TextEncoder();
  let isOpen = true;
  const stream = new ReadableStream({
    async start(controller) {
      await write((line) => {
        // Nobody reads any more when the visitor has left.
        if (isOpen) controller.enqueue(encoder.encode(JSON.stringify(line) + '\n'));
      });
      if (isOpen) controller.close();
    },
    cancel() { isOpen = false; },
  });
  return new Response(stream, { headers: { ...corsHeaders, 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-cache' } });
};

// Two lines: the Bulgarian text as soon as it is ready, then what it says in the reader's language.
const answerWithReadBack = (body: { result: string }, language: string, ask: AskModel) =>
  answerInLines(async (send) => {
    send(body);
    send({
      readBack: await readBack(body.result, language, ask).catch((error) => {
        console.error('fix-text, read back:', error instanceof Error ? error.message : error);
        return null;
      }),
    });
  });

const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');
    if (!OPENAI_API_KEY) throw new Error('OPENAI_API_KEY not set');
    const supabaseAdmin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SERVICE_ROLE_KEY')!);

    // For the owner's page. The visitor does not wait for it, and a correction never fails because of it.
    const record = (kind: Kind | 'refused' | 'failed', { checks = 0, calls = 0, input = 0, output = 0, cost = 0 }) => {
      const saved = supabaseAdmin
        .rpc('record_spending', { p_kind: kind, p_checks: checks, p_calls: calls, p_input: input, p_output: output, p_cost: cost })
        .then(({ error }) => { if (error) console.error('fix-text, spending:', error.message); }, () => {});
      // Supabase keeps the function alive until this is done.
      (globalThis as any).EdgeRuntime?.waitUntil(saved);
    };

    const { text, fileBase64, fingerprint, readBackIn, withProgress, explainIn } = await req.json();
    const explainLanguage = explainIn === 'bg' ? 'Bulgarian, in simple everyday words without official language' : READER_LANGUAGES.get(explainIn);
    if (explainIn && !explainLanguage) throw new RequestError(400, 'Unknown language');

    // Who is asking. Visitors are counted per browser, accounts per account, and everybody without Pro per address too.
    let subject: string;
    let ip: string | null = null;
    let isPro = false;
    const token = req.headers.get('Authorization')?.replace('Bearer ', '');
    if (token && token !== 'null' && token !== 'undefined') {
      const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);
      if (error || !user) throw new RequestError(401, 'Unauthorized');
      // app_metadata can only be written with the service key; user_metadata is
      // editable by the user, so it must never decide what they are entitled to.
      isPro = user.app_metadata?.plan === 'pro' || user.app_metadata?.plan === 'yearly';
      subject = `u:${user.id}`;
      if (!isPro) ip = addressOf(req);
    } else {
      if (typeof fingerprint !== 'string' || !/^[0-9a-f]{64}$/.test(fingerprint)) throw new RequestError(400, 'Fingerprint required');
      subject = `f:${fingerprint}`;
      ip = addressOf(req);
    }

    // What has to be corrected.
    let zip: JSZip | null = null;
    let source: string;
    if (typeof fileBase64 === 'string') {
      if (fileBase64.length > 8_000_000) throw new RequestError(413, 'File too large');
      zip = await new JSZip().loadAsync(Uint8Array.from(atob(fileBase64), (c) => c.charCodeAt(0)))
        .catch(() => { throw new RequestError(400, 'Not a Word file'); });
      const file = zip!.file("word/document.xml");
      if (!file) throw new RequestError(400, 'Not a Word file');
      source = await file.async("string");
    } else source = typeof text === 'string' ? text : '';
    const chars = (zip ? extractPreviewText(source) : source).trim().length;
    if (!chars) throw new RequestError(400, 'No text provided');
    // A little more than promised, because the site counts without line breaks.
    if (chars > MAX_CHARS * 1.1) {
      record('refused', { checks: 1 });
      return answer({ error: 'Text too long', limitReason: 'long' }, 429);
    }

    const { data: usage, error: usageError } = await supabaseAdmin
      .rpc('use_check', { p_subject: subject, p_ip: ip, p_chars: chars, p_is_pro: isPro });
    if (usageError) throw new Error('Limit check failed: ' + usageError.message);
    const remaining = isPro ? undefined : { checks: usage.checks, resetAt: usage.resetAt };
    if (!usage.allowed) {
      record('refused', { checks: 1 });
      return answer({ error: 'Limit reached', limitReason: usage.reason, resetAt: usage.resetAt, remaining }, 429);
    }

    const kind: Kind = zip ? 'document' : explainLanguage ? 'letter' : 'text';
    record(kind, { checks: 1 });
    const ask: AskModel = (request, part = kind) =>
      askModel(request, OPENAI_API_KEY, (used) => record(part, { calls: 1, ...spendingOf(used) }));

    const release = () => {
      record('failed', { checks: 1 });
      return supabaseAdmin.rpc('release_check', { p_subject: subject, p_ip: ip, p_chars: chars });
    };
    const correctFile = async (onProgress?: OnProgress) => {
      const corrected = await correctDocx(source, ask, onProgress);
      zip!.file("word/document.xml", corrected);
      return { result: extractPreviewText(corrected), fileResult: await zip!.generateAsync({ type: "base64" }), remaining };
    };
    // A long file takes a while. Every finished part is reported, which also keeps the connection open.
    if (zip && withProgress === true) {
      return answerInLines(async (send) => {
        try {
          send({ progress: 0 });
          send(await correctFile((progress) => send({ progress })));
        } catch (error) {
          console.error('fix-text:', error instanceof Error ? error.message : error);
          await release();
          send({ error: 'Correction failed' });
        }
      });
    }

    try {
      if (explainLanguage && !zip) {
        const today = new Date().toISOString().slice(0, 10);
        const explanation = await explainInLanguage(explainIn, () =>
          ask({ system: explainPrompt(explainLanguage, today), content: letterToExplain(explainLanguage, source) }));
        return answer({ explanation, remaining });
      }
      if (!zip) {
        const body = { result: await correctText(source, ask), remaining };
        const language = READER_LANGUAGES.get(readBackIn);
        return language && body.result.trim() ? answerWithReadBack(body, language, ask) : answer(body);
      }
      return answer(await correctFile());
    } catch (error) {
      await release();
      throw error;
    }
  } catch (error) {
    if (error instanceof RequestError) return answer({ error: error.message }, error.status);
    console.error('fix-text:', error instanceof Error ? error.message : error);
    return answer({ error: 'Correction failed' }, 500);
  }
});
