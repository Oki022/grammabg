import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, Download, Loader2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import LimitDialog, { type LimitKind } from "@/components/editor/LimitDialog";
import ReadBackRow, { type ReadBack } from "@/components/editor/ReadBackRow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readerLanguage } from "@/i18n/languages";
import { useLanguage } from "@/i18n/LanguageContext";
import { correctText, LimitError, NetworkError, SignedOutError, SlowError } from "@/lib/corrector";
import { PHONE_KEY } from "@/lib/device";
import { saveBlob } from "@/lib/files";
import { saveToHistory } from "@/lib/history";
import { protectData } from "@/lib/protectData";
import { cn } from "@/lib/utils";
import { visitAction } from "@/lib/visit";

/** The stamp has room for this many letters. A longer name gives its first part. */
const MAX_NAME = 15;
const MAX_CHARS = 5000;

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
const withoutEnding = (body: string) => {
  const lines = body.split("\n");
  const filled = lines.flatMap((line, i) => (line.trim() ? [i] : []));
  // After the ending only a name follows.
  const last = filled.slice(-2).find((i) => i > 0 && ENDING.test(lines[i].trim()));
  return last === undefined ? body : lines.slice(0, last).join("\n").trim();
};

interface Draft { reader: Reader; to: string; subject: string; body: string }
const EMPTY: Draft = { reader: "office", to: "", subject: "", body: "" };

/** A letter that is not finished survives a reload, but not the closed tab. */
const draftKey = (userId: string) => `grammabg-letter-${userId}`;
const readDraft = (userId: string): Draft => {
  try {
    const saved = { ...EMPTY, ...JSON.parse(sessionStorage.getItem(draftKey(userId)) ?? "{}") };
    return saved.reader in FRAMES ? saved : EMPTY;
  } catch {
    return EMPTY;
  }
};

/** A sheet to write on. What is written in any language becomes a Bulgarian letter that can be sent as it is. */
const LetterWriter = ({ userId, name, email }: { userId: string; name: string; email?: string }) => {
  const { t, language } = useLanguage();
  const w = t.profile.letterWriter;
  const field = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState(() => readDraft(userId));
  const [phone, setPhone] = useState(() => localStorage.getItem(PHONE_KEY) ?? "");
  const [working, setWorking] = useState(false);
  /** What the corrector gave back, and what was written before. The stamp stays only while nothing is changed. */
  const [done, setDone] = useState<{ subject: string; body: string; before: Draft } | null>(null);
  const [readBack, setReadBack] = useState<ReadBack | null>(null);
  const [copied, setCopied] = useState(false);
  const [limit, setLimit] = useState<LimitKind | null>(null);
  /** The last request. An older answer is dropped. */
  const latest = useRef(0);

  const { reader, to, subject, body } = draft;
  const { greeting, closing, end, isFormal } = FRAMES[reader];
  const hasGreeting = GREETING.test(body.trim().split("\n", 1)[0].trim());
  const usedSubject = isFormal ? subject.trim() : "";
  const isDone = !!done && done.body === body && done.subject === subject;
  const contacts = isFormal ? [phone.trim() && `Тел.: ${phone.trim()}`, email && `Имейл: ${email}`].filter((line): line is string => !!line) : [];
  const now = new Date();
  const date = `${String(now.getDate()).padStart(2, "0")}.${String(now.getMonth() + 1).padStart(2, "0")}.${now.getFullYear()} г.`;

  useEffect(() => sessionStorage.setItem(draftKey(userId), JSON.stringify(draft)), [draft, userId]);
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

  const change = (part: Partial<Draft>) => { setDraft((old) => ({ ...old, ...part })); setCopied(false); };
  const savePhone = (next: string) => {
    setPhone(next);
    if (next.trim()) localStorage.setItem(PHONE_KEY, next.trim());
    else localStorage.removeItem(PHONE_KEY);
  };

  const make = async () => {
    const own = body.trim();
    if (!own || working) return;
    const request = ++latest.current;
    setWorking(true);
    setReadBack(null);
    try {
      // The subject goes along as the first line, so it costs no second check.
      const source = usedSubject ? `${usedSubject}\n\n${own}` : own;
      const back = readerLanguage(source, language);
      const answer = await correctText(source, back);
      const output = protectData(source, answer.text);
      const cut = usedSubject ? output.indexOf("\n") : -1;
      const next = cut > 0 ? { subject: output.slice(0, cut).trim(), body: withoutEnding(output.slice(cut).trim()) } : { subject, body: withoutEnding(output) };
      setDone({ ...next, before: draft });
      change(next);
      if (back && answer.readBack) {
        setReadBack({ language: back });
        answer.readBack.then((text) => { if (latest.current === request) setReadBack({ language: back, text }); });
      }
      saveToHistory({ kind: "text", original: source, corrected: output }, userId);
    } catch (error) {
      if (error instanceof LimitError) {
        if (error.reason === "busy") toast.error(t.errors.busy, { duration: 8000 });
        else setLimit(error.reason === "long" || error.reason === "monthly" ? error.reason : "daily");
      } else toast.error(error instanceof SlowError ? t.errors.slow : error instanceof NetworkError ? t.errors.network : error instanceof SignedOutError ? t.errors.unauthorized : t.errors.generic);
    } finally {
      setWorking(false);
    }
  };

  const undo = () => {
    latest.current++;
    if (done) change({ subject: done.before.subject, body: done.before.body });
    setDone(null);
    setReadBack(null);
  };

  /** The whole letter, one text for each paragraph. */
  const paragraphs = () => [
    ...(isFormal && to.trim() ? [`До: ${to.trim()}`] : []),
    ...(usedSubject ? [`Относно: ${usedSubject}`] : []),
    ...(hasGreeting ? [] : [greeting]),
    ...body.trim().split(/\n+/).filter((line) => line.trim()),
    closing,
    ...(reader === "office" ? [date] : []),
  ];
  const signature = () => [end, name, ...contacts];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText([...paragraphs(), signature().join("\n")].join("\n\n"));
      visitAction("copy");
      setCopied(true);
    } catch {
      toast.error(t.editor.errors.copy);
    }
  };
  const download = async () => {
    try {
      const { createDocx, DOCX_MIME } = await import("@/lib/document/docx");
      saveBlob(new Blob([(await createDocx([...paragraphs(), "", ...signature()])) as BlobPart], { type: DOCX_MIME }), "Писмо.docx");
    } catch {
      toast.error(t.editor.errors.download);
    }
  };

  return (
    <div className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]">
      <div>
        <p className="text-pretty text-lg text-muted-foreground">{w.intro}</p>
        <div role="group" aria-label={w.to} className="mt-5 flex flex-wrap gap-2">
          {READERS.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === reader}
              onClick={() => change({ reader: key })}
              className={cn(
                "rounded-lg border px-4 py-2 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                key === reader ? "border-primary bg-accent text-accent-foreground" : "border-border bg-card hover:border-primary/50",
              )}
            >
              {w[key]}
            </button>
          ))}
        </div>
        {isFormal && (
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
            <Field label={w.recipient}><Input dir="auto" maxLength={120} value={to} placeholder={w.recipientExample} onChange={(event) => change({ to: event.target.value })} /></Field>
            <Field label={w.subject}><Input dir="auto" maxLength={150} value={subject} placeholder={w.subjectExample} disabled={working} onChange={(event) => change({ subject: event.target.value })} /></Field>
            <Field label={w.phone} note={w.phoneNote}><Input type="tel" dir="ltr" autoComplete="tel" maxLength={25} value={phone} onChange={(event) => savePhone(event.target.value)} /></Field>
          </div>
        )}
      </div>

      <div className="min-w-0 overflow-hidden rounded-md border border-border bg-card shadow-card-premium">
        <div lang="bg" dir="ltr" className="px-6 py-8 text-left text-[17px] leading-8 sm:px-12 sm:py-10">
          {isFormal && (to.trim() || usedSubject) && (
            <div className="mb-6 break-words">
              {to.trim() && <p>До: {to.trim()}</p>}
              {usedSubject && <p className="font-semibold">Относно: {usedSubject}</p>}
            </div>
          )}
          {!hasGreeting && <p>{greeting}</p>}
          <textarea
            ref={field}
            lang={isDone ? "bg" : undefined}
            dir="auto"
            rows={4}
            maxLength={MAX_CHARS}
            value={body}
            readOnly={working}
            aria-label={w.body}
            placeholder={w.placeholder}
            onChange={(event) => change({ body: event.target.value })}
            className={cn(
              "letter-lines my-4 block w-full resize-none overflow-hidden bg-transparent leading-8 outline-none transition-opacity placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-8 focus-visible:ring-offset-card",
              isDone && "letter-done",
              working && "animate-pulse",
            )}
          />
          <p className="text-pretty">{closing}</p>
          <div className="relative mt-5 min-h-24 pe-28">
            {reader === "office" && <p className="mb-3">{date}</p>}
            <p>{end}</p>
            <p className="break-words font-semibold">{name}</p>
            {isDone && <Stamp name={name} />}
          </div>
          {contacts.map((line) => <p key={line} className="break-words text-base text-muted-foreground">{line}</p>)}
        </div>

        {readBack && isDone && <ReadBackRow readBack={readBack} />}

        <div className="flex flex-wrap items-center gap-3 border-t border-border bg-secondary/40 px-6 py-4 sm:px-12">
          {isDone ? (
            <Button size="lg" onClick={download}><Download aria-hidden="true" /> {w.word}</Button>
          ) : (
            <Button size="lg" disabled={!body.trim() || working} onClick={make}>
              {working && <Loader2 className="animate-spin" aria-hidden="true" />} {working ? t.editor.fixing : w.make}
            </Button>
          )}
          <Button size="lg" variant="outline" className="px-5" disabled={working} onClick={copy}>
            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            <span aria-live="polite">{copied ? t.editor.copied : t.buttons.copy}</span>
          </Button>
          {done && !working && <Button size="lg" variant="ghost" className="px-4" onClick={undo}><Undo2 aria-hidden="true" /> {w.undo}</Button>}
          {!done && <p className="text-sm text-muted-foreground">{w.cost}</p>}
        </div>
      </div>
      <LimitDialog kind={limit} onClose={() => setLimit(null)} />
    </div>
  );
};

const Field = ({ label, note, children }: { label: string; note?: string; children: ReactNode }) => (
  <label className="block font-medium">
    {label}
    <div className="mt-1.5">{children}</div>
    {note && <span className="mt-1.5 block text-sm font-normal text-muted-foreground">{note}</span>}
  </label>
);

const Stamp = ({ name }: { name: string }) => {
  const short = name.length > MAX_NAME ? name.split(/\s+/)[0].slice(0, MAX_NAME) : name;
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" className="stamp pointer-events-none absolute -right-2 -top-2 h-28 w-28 text-primary">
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

export default LetterWriter;
