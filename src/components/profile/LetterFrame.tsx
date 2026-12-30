import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Copy, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import LimitDialog, { type LimitKind } from "@/components/editor/LimitDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LANGUAGES, readerLanguage, type Language } from "@/i18n/languages";
import { useLanguage } from "@/i18n/LanguageContext";
import { correctText, LimitError, NetworkError, SignedOutError, SlowError } from "@/lib/corrector";
import { PHONE_KEY } from "@/lib/device";
import { saveBlob } from "@/lib/files";
import { saveToHistory } from "@/lib/history";
import { protectData } from "@/lib/protectData";
import { cn } from "@/lib/utils";

/** The stamp has room for this many letters. A longer name gives its first part. */
const MAX_NAME = 15;
const MAX_CHARS = 3000;

/** The letter itself is always Bulgarian, whatever the language of the site. */
const FRAMES = {
  office: { greeting: "Уважаеми госпожи и господа,", closing: "Моля да ми отговорите писмено.", end: "С уважение,", isFormal: true },
  company: { greeting: "Здравейте,", closing: "При въпроси съм на разположение.", end: "Поздрави,", isFormal: true },
  friend: { greeting: "Здравей,", closing: "Благодаря ти предварително.", end: "Поздрави,", isFormal: false },
};
type Reader = keyof typeof FRAMES;
const READERS = Object.keys(FRAMES) as Reader[];

/** People often write their own greeting and ending. Then the letter must not have two. */
const GREETING = /^(здравей|здрасти|уважаем|добър ден|добро утро|добър вечер|скъп|мил[аи]? )[^\n.?]{0,80}$/i;
const ENDING = /^(с уважение|с почит|с поздрав|поздрави|сърдечни поздрави|искрено ваш)[^\n?]{0,60}$/i;
const withoutEnding = (text: string) => {
  const lines = text.split("\n");
  const filled = lines.flatMap((line, i) => (line.trim() ? [i] : []));
  // After the ending only a name follows.
  const last = filled.slice(-2).find((i) => i > 0 && ENDING.test(lines[i].trim()));
  return last === undefined ? text : lines.slice(0, last).join("\n").trim();
};

/** The first and the last lines of a Bulgarian letter for the chosen reader. The own text is written between them and becomes Bulgarian. */
const LetterFrame = ({ name, email, userId }: { name: string; email?: string; userId: string }) => {
  const { t, language } = useLanguage();
  const f = t.profile.letterFrame;
  const paper = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState("");
  const [working, setWorking] = useState(false);
  /** The text as the corrector gave it back. It counts only while nothing is changed in it. */
  const [done, setDone] = useState<string | null>(null);
  /** What the Bulgarian text says in the reader's language. */
  const [meaning, setMeaning] = useState<{ language: Language; text: string } | null>(null);
  const [limit, setLimit] = useState<LimitKind | null>(null);
  const [reader, setReader] = useState<Reader>("office");
  const [phone, setPhone] = useState(() => localStorage.getItem(PHONE_KEY) ?? "");
  /** Every change stamps again. 0 = not seen yet. */
  const [stamped, setStamped] = useState(0);
  const [copied, setCopied] = useState(false);
  const now = new Date();
  const date = `${String(now.getDate()).padStart(2, "0")}.${String(now.getMonth() + 1).padStart(2, "0")}.${now.getFullYear()} г.`;

  const { greeting, closing, end, isFormal } = FRAMES[reader];
  const isDone = !!body.trim() && body === done;
  const hasGreeting = GREETING.test(body.trim().split("\n", 1)[0].trim());
  const contacts = isFormal ? [phone.trim() && `Тел.: ${phone.trim()}`, email && `Имейл: ${email}`].filter(Boolean) : [];

  useEffect(() => {
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setStamped(1);
      seen.disconnect();
    }, { threshold: 0.9 });
    seen.observe(paper.current!);
    return () => seen.disconnect();
  }, []);

  // The sheet grows with the text.
  useLayoutEffect(() => {
    const area = field.current!;
    area.style.height = "auto";
    area.style.height = `${area.scrollHeight}px`;
  }, [body]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const choose = (next: Reader) => {
    setReader(next);
    setCopied(false);
    setStamped((times) => times + 1);
  };

  const savePhone = (next: string) => {
    setPhone(next);
    if (next.trim()) localStorage.setItem(PHONE_KEY, next.trim());
    else localStorage.removeItem(PHONE_KEY);
  };

  const write = (text: string) => {
    setBody(text);
    setCopied(false);
  };

  const make = async () => {
    const source = body.trim();
    setWorking(true);
    setMeaning(null);
    try {
      const back = readerLanguage(source, language);
      const answer = await correctText(source, back);
      const output = protectData(source, answer.text);
      const letter = withoutEnding(output);
      setBody(letter);
      setDone(letter);
      setStamped((times) => times + 1);
      if (back) answer.readBack?.then((text) => { if (text) setMeaning({ language: back, text }); });
      saveToHistory({ kind: "text", original: source, corrected: output }, userId);
    } catch (error) {
      if (error instanceof LimitError && error.reason !== "busy") setLimit(error.reason === "long" || error.reason === "monthly" ? error.reason : "daily");
      else toast.error(error instanceof LimitError ? t.errors.busy : error instanceof SlowError ? t.errors.slow : error instanceof NetworkError ? t.errors.network : error instanceof SignedOutError ? t.errors.unauthorized : t.errors.generic);
    } finally {
      setWorking(false);
    }
  };

  /** One text for each paragraph. Without an own text there is an empty place for it. */
  const paragraphs = () => [
    ...(hasGreeting ? [] : [greeting]),
    ...(body.trim() ? body.split("\n").filter((line) => line.trim()) : [""]),
    closing,
    ...(reader === "office" ? [date] : []),
  ];
  const signature = [end, name, ...contacts];

  const download = async () => {
    try {
      const { createDocx, DOCX_MIME } = await import("@/lib/document/docx");
      saveBlob(new Blob([(await createDocx([...paragraphs(), ...signature])) as BlobPart], { type: DOCX_MIME }), "Писмо.docx");
    } catch {
      toast.error(t.editor.errors.download);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText([...paragraphs(), signature.join("\n")].join("\n\n"));
      setCopied(true);
      setStamped((times) => times + 1);
    } catch {
      toast.error(t.errors.generic);
    }
  };

  return (
    <div className="max-w-[22rem]">
      <p className="text-pretty text-muted-foreground">{f.intro}</p>
      <div role="group" aria-label={f.to} className="mt-4 flex flex-wrap gap-2">
        {READERS.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === reader}
            onClick={() => choose(key)}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              key === reader ? "border-primary bg-accent text-accent-foreground" : "border-border bg-card hover:border-primary/50",
            )}
          >
            {f[key]}
          </button>
        ))}
      </div>

      <div ref={paper} lang="bg" dir="ltr" className="mt-4 overflow-hidden rounded-md border border-border bg-card px-6 py-6 text-left shadow-card-premium">
        {!hasGreeting && <p>{greeting}</p>}
        {/* The place of the own text. The grey lines stand there until something is written. */}
        <div className="relative my-3">
          <textarea
            ref={field}
            dir="auto"
            rows={3}
            maxLength={MAX_CHARS}
            value={body}
            readOnly={working}
            aria-label={f.body}
            placeholder={f.placeholder}
            onChange={(event) => write(event.target.value)}
            className={cn("block w-full resize-none overflow-hidden rounded-sm bg-transparent outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-card", working && "animate-pulse")}
          />
          {!body && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-1.5 space-y-2.5">
              {["94%", "56%"].map((width) => <div key={width} className="h-1.5 rounded-full bg-foreground/10" style={{ width }} />)}
            </div>
          )}
        </div>
        <p className="text-pretty">{closing}</p>
        <div className="relative mt-4 min-h-24 pe-28">
          {reader === "office" && <p className="mb-3">{date}</p>}
          <p>{end}</p>
          <p className={cn("break-words font-semibold", name.length > MAX_NAME ? "text-sm" : "text-lg")}>{name}</p>
          {stamped > 0 && <Stamp key={stamped} name={name} />}
        </div>
        {contacts.length > 0 && <div className="mt-2 space-y-0.5 text-sm text-muted-foreground">{contacts.map((line) => <p key={line as string} className="break-all">{line}</p>)}</div>}
      </div>

      {meaning && isDone && (
        <div className="mt-4 text-sm">
          <p className="font-medium">{t.editor.readBack.title}</p>
          <p lang={meaning.language} dir={LANGUAGES[meaning.language].dir} className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">{meaning.text}</p>
        </div>
      )}

      {isFormal && (
        <label className="mt-4 block text-sm font-medium">
          {f.phone}
          <Input type="tel" dir="ltr" autoComplete="tel" maxLength={25} value={phone} onChange={(event) => savePhone(event.target.value)} className="mt-1.5" />
          <span className="mt-1.5 block font-normal text-muted-foreground">{f.phoneNote}</span>
        </label>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {isDone ? (
          <Button onClick={download}><Download aria-hidden="true" /> {f.word}</Button>
        ) : (
          <Button disabled={!body.trim() || working} onClick={make}>
            {working && <Loader2 className="animate-spin" aria-hidden="true" />} {working ? t.editor.fixing : f.make}
          </Button>
        )}
        <Button variant="outline" disabled={working} onClick={copy}>
          {copied ? <Check className="me-1 h-4 w-4" aria-hidden="true" /> : <Copy className="me-1 h-4 w-4" aria-hidden="true" />}
          <span aria-live="polite">{copied ? t.editor.copied : t.buttons.copy}</span>
        </Button>
      </div>
      <LimitDialog kind={limit} onClose={() => setLimit(null)} />
    </div>
  );
};

const Stamp = ({ name }: { name: string }) => {
  const short = name.length > MAX_NAME ? name.split(/\s+/)[0].slice(0, MAX_NAME) : name;
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" className="stamp pointer-events-none absolute -right-2 top-0 h-24 w-24 text-primary">
      <defs>
        <path id="stamp-top" d="M 17 60 A 43 43 0 0 1 103 60" />
        <path id="stamp-bottom" d="M 10 60 A 50 50 0 0 0 110 60" />
      </defs>
      <g fill="none" stroke="currentColor"><circle cx="60" cy="60" r="57" strokeWidth="2.5" /><circle cx="60" cy="60" r="35" strokeWidth="1.25" /></g>
      <g fill="currentColor" textAnchor="middle" fontWeight="700" className="font-display">
        <text fontSize={short.length > 11 ? 10 : 12}><textPath href="#stamp-top" startOffset="50%">{short.toLocaleUpperCase("bg")}</textPath></text>
        <text fontSize="10" letterSpacing="1.5"><textPath href="#stamp-bottom" startOffset="50%">GRAMMABG</textPath></text>
      </g>
      <path d="M 45 61 L 56 72 L 77 48" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

export default LetterFrame;
