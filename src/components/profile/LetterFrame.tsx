import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Copy, Download, Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import LimitDialog, { type LimitKind } from "@/components/editor/LimitDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { bulgarianDay, DAY_FIELDS, DOCUMENTS, fill, piecesOf, SITUATION_IDS, SITUATIONS, type DocumentId, type FieldId, type GapId, type SituationId, type Values } from "@/content/situations";
import { LANGUAGES, readerLanguage, type Language } from "@/i18n/languages";
import { useLanguage } from "@/i18n/LanguageContext";
import { correctText, LimitError, NetworkError, SignedOutError, SlowError } from "@/lib/corrector";
import { ADDRESS_KEY, NAME_KEY, PHONE_KEY } from "@/lib/device";
import { saveBlob } from "@/lib/files";
import { saveToHistory } from "@/lib/history";
import { protectData } from "@/lib/protectData";
import { cn } from "@/lib/utils";
import { visitAction } from "@/lib/visit";

/** The stamp has room for this many letters. A longer name gives its first part. */
const MAX_NAME = 15;
const MAX_CHARS = 3000;
const MAX_FIELD = 80;
/** They stand in half a line. */
const SHORT_FIELDS: FieldId[] = ["leaveDay", "deposit", "billDay", "amount"];
const fieldId = (gap: GapId) => `letter-${gap}`;

/** Something about the person that this browser remembers. */
const useRemembered = (key: string, first = "") => {
  const [value, setValue] = useState(() => localStorage.getItem(key) ?? first);
  const save = (next: string) => {
    setValue(next);
    if (next.trim()) localStorage.setItem(key, next.trim());
    else localStorage.removeItem(key);
  };
  return [value, save] as const;
};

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

/** A Bulgarian letter that is ready for a situation and only has gaps to fill in, or a frame around the own text, which becomes Bulgarian. */
const LetterFrame = ({ name: accountName, email, userId }: { name: string; email?: string; userId: string }) => {
  const { t, language } = useLanguage();
  const f = t.profile.letterFrame;
  const paper = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const details = useRef<HTMLDetailsElement>(null);
  /** null = the own text. */
  const [situation, setSituation] = useState<SituationId | null>("rent");
  const [values, setValues] = useState<Values>({});
  /** The line above the greeting, when a ready letter was opened for changing. */
  const [ownTo, setOwnTo] = useState("");
  const [fullName, setFullName] = useRemembered(NAME_KEY, accountName);
  const [address, setAddress] = useRemembered(ADDRESS_KEY);
  const [body, setBody] = useState("");
  const [working, setWorking] = useState(false);
  /** The text as the corrector gave it back. It counts only while nothing is changed in it. */
  const [done, setDone] = useState<string | null>(null);
  /** What the Bulgarian text says in the reader's language. */
  const [meaning, setMeaning] = useState<{ language: Language; text: string } | null>(null);
  const [limit, setLimit] = useState<LimitKind | null>(null);
  const [reader, setReader] = useState<Reader>("office");
  const [phone, setPhone] = useRemembered(PHONE_KEY);
  /** Every change stamps again. 0 = not seen yet. */
  const [stamped, setStamped] = useState(0);
  const [copied, setCopied] = useState(false);
  const date = bulgarianDay(new Date());
  const name = fullName.trim() || accountName;

  const ready = situation && SITUATIONS[situation];
  const allValues: Values = { ...values, address };
  const lines = ready ? [...(ready.to ? [ready.to] : []), ...ready.lines] : [];
  const isComplete = !!ready && lines.every((line) => piecesOf(line, allValues).every((piece) => !piece.gap || piece.text));
  const { end, isFormal } = ready ? FRAMES.office : FRAMES[reader];
  const { greeting, closing } = ready || FRAMES[reader];
  const hasDate = !!ready || reader === "office";
  const isDone = !!body.trim() && body === done;
  const hasGreeting = GREETING.test(body.trim().split("\n", 1)[0].trim());
  const contacts = isFormal ? [ready && !lines.some((line) => line.includes("{address}")) && address.trim() && `Адрес: ${address.trim()}`, phone.trim() && `Тел.: ${phone.trim()}`, email && `Имейл: ${email}`].filter(Boolean) : [];

  useEffect(() => {
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setStamped(1);
      seen.disconnect();
    }, { threshold: 0.9 });
    seen.observe(paper.current!);
    return () => seen.disconnect();
  }, []);

  // The stamp comes down again when the last gap is filled.
  useEffect(() => {
    if (isComplete) setStamped((times) => times + 1);
  }, [isComplete]);

  // The sheet grows with the text.
  useLayoutEffect(() => {
    const area = field.current;
    if (!area) return;
    area.style.height = "auto";
    area.style.height = `${area.scrollHeight}px`;
  }, [body, situation]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const chooseSituation = (next: SituationId | null) => {
    if (next) visitAction(`ready-${next}`);
    setSituation(next);
    setCopied(false);
    setStamped((times) => times + 1);
  };

  const setValue = (gap: FieldId, value: string) => {
    // The first situation is open from the start, so it counts only when somebody uses it.
    if (situation) visitAction(`ready-${situation}`);
    setValues((known) => ({ ...known, [gap]: value }));
    setCopied(false);
  };

  const goTo = (gap: GapId) => {
    if (gap === "address" && details.current) details.current.open = true;
    document.getElementById(fieldId(gap))?.focus();
  };

  /** The ready letter becomes an own text. It is already Bulgarian, so it can be taken without a check. */
  const openForChanges = () => {
    if (!ready) return;
    const text = [ready.greeting, ...ready.lines].map((line) => fill(line, allValues)).join("\n");
    setOwnTo(ready.to ? fill(ready.to, allValues) : "");
    setReader("office");
    setMeaning(null);
    setBody(text);
    setDone(text);
    chooseSituation(null);
  };

  const choose = (next: Reader) => {
    setReader(next);
    setCopied(false);
    setStamped((times) => times + 1);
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
  const paragraphs = () => ready ? [
    ...(ready.to ? [fill(ready.to, allValues)] : []),
    greeting,
    ...ready.lines.map((line) => fill(line, allValues)),
    closing,
    date,
  ] : [
    ...(ownTo ? [ownTo] : []),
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
      visitAction("copy");
      setStamped((times) => times + 1);
    } catch {
      toast.error(t.errors.generic);
    }
  };

  return (
    <div className="max-w-[22rem]">
      <p className="text-pretty text-muted-foreground">{ready ? f.intro : f.ownIntro}</p>
      <div role="group" aria-label={f.topic} className="mt-4 flex flex-wrap gap-2">
        {SITUATION_IDS.map((id) => <Chip key={id} isOn={id === situation} onClick={() => chooseSituation(id)}>{f.situations[id].name}</Chip>)}
        <Chip isOn={!situation} onClick={() => chooseSituation(null)}>{f.own}</Chip>
      </div>
      {!ready && (
        <div role="group" aria-label={f.to} className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
          {READERS.map((key) => <Chip key={key} isOn={key === reader} onClick={() => choose(key)}>{f[key]}</Chip>)}
        </div>
      )}

      <div ref={paper} lang="bg" dir="ltr" className="mt-4 overflow-hidden rounded-md border border-border bg-card px-6 py-6 text-left shadow-card-premium">
        {ready ? (
          <>
            {ready.to && <p className="mb-3 font-medium"><Line line={ready.to} values={allValues} onGap={goTo} /></p>}
            <p>{greeting}</p>
            <div className="my-3 space-y-2">
              {ready.lines.map((line) => <p key={line} className="text-pretty"><Line line={line} values={allValues} onGap={goTo} /></p>)}
            </div>
          </>
        ) : (
          <>
            {ownTo && <p className="mb-3 font-medium">{ownTo}</p>}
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
          </>
        )}
        <p className="text-pretty">{closing}</p>
        <div className="relative mt-4 min-h-24 pe-28">
          {hasDate && <p className="mb-3">{date}</p>}
          <p>{end}</p>
          <p className={cn("break-words font-semibold", name.length > MAX_NAME ? "text-sm" : "text-lg")}>{name}</p>
          {stamped > 0 && <Stamp key={stamped} name={name} />}
        </div>
        {contacts.length > 0 && <div className="mt-2 space-y-0.5 text-sm text-muted-foreground">{contacts.map((line) => <p key={line as string} className="break-all">{line}</p>)}</div>}
      </div>

      {ready && situation && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {ready.fields.map((gap) => (
              <label key={gap} className={cn("block text-sm font-medium", !SHORT_FIELDS.includes(gap) && "col-span-2")}>
                {f.gaps[gap]}
                {gap === "document" ? (
                  <select
                    id={fieldId(gap)}
                    value={values[gap] ?? ""}
                    onChange={(event) => setValue(gap, event.target.value)}
                    className="mt-1.5 block h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="" />
                    {(Object.keys(DOCUMENTS) as DocumentId[]).map((id) => <option key={id} value={id}>{f.documents[id]}</option>)}
                  </select>
                ) : (
                  <Input
                    id={fieldId(gap)}
                    type={DAY_FIELDS.includes(gap) ? "date" : "text"}
                    inputMode={gap === "deposit" || gap === "amount" ? "decimal" : undefined}
                    dir="auto"
                    maxLength={MAX_FIELD}
                    value={values[gap] ?? ""}
                    onChange={(event) => setValue(gap, event.target.value)}
                    className="mt-1.5 font-normal"
                  />
                )}
              </label>
            ))}
          </div>
          <p className="mt-3 text-pretty text-sm text-muted-foreground">{f.situations[situation].hint}</p>
          {f.situations[situation].lines.length > 0 && (
            <details className="group mt-3 text-sm">
              <Summary>{f.meaning}</Summary>
              <div className="mt-2 space-y-1 text-muted-foreground">
                {f.situations[situation].lines.map((line) => <p key={line}>{piecesOf(line, allValues, f.documents).map((piece) => piece.text || (piece.gap ? "…" : "")).join("")}</p>)}
              </div>
            </details>
          )}
        </>
      )}

      {!ready && meaning && isDone && (
        <div className="mt-4 text-sm">
          <p className="font-medium">{t.editor.readBack.title}</p>
          <p lang={meaning.language} dir={LANGUAGES[meaning.language].dir} className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">{meaning.text}</p>
        </div>
      )}

      <details ref={details} className="group mt-3 text-sm">
        <Summary>{f.mine}</Summary>
        <div className="mt-2 space-y-3">
          <p className="text-pretty text-muted-foreground">{f.mineNote}</p>
          <label className="block font-medium">
            {f.fullName}
            <Input dir="auto" autoComplete="name" maxLength={60} value={fullName} onChange={(event) => setFullName(event.target.value)} className="mt-1.5 font-normal" />
          </label>
          <label className="block font-medium">
            {f.address}
            <Input id={fieldId("address")} dir="auto" autoComplete="street-address" maxLength={120} value={address} onChange={(event) => setAddress(event.target.value)} className="mt-1.5 font-normal" />
          </label>
          <label className="block font-medium">
            {f.phone}
            <Input type="tel" dir="ltr" autoComplete="tel" maxLength={25} value={phone} onChange={(event) => setPhone(event.target.value)} className="mt-1.5 font-normal" />
          </label>
        </div>
      </details>
      <div className="mt-4 flex flex-wrap gap-2">
        {ready || isDone ? (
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
        {ready && <Button variant="ghost" onClick={openForChanges}><Pencil aria-hidden="true" /> {f.edit}</Button>}
      </div>
      <LimitDialog kind={limit} onClose={() => setLimit(null)} />
    </div>
  );
};

const Chip = ({ isOn, onClick, children }: { isOn: boolean; onClick: () => void; children: ReactNode }) => (
  <button
    type="button"
    aria-pressed={isOn}
    onClick={onClick}
    className={cn(
      "rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      isOn ? "border-primary bg-accent text-accent-foreground" : "border-border bg-card hover:border-primary/50",
    )}
  >
    {children}
  </button>
);

const Summary = ({ children }: { children: ReactNode }) => (
  <summary className="flex cursor-pointer list-none items-center gap-1 rounded-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
    {children} <ChevronDown aria-hidden="true" className="h-4 w-4 transition-transform group-open:rotate-180" />
  </summary>
);

/** A sentence with its gaps. An empty gap says what belongs there and leads to its field. */
const Line = ({ line, values, onGap }: { line: string; values: Values; onGap: (gap: GapId) => void }) => {
  const { t, language } = useLanguage();
  const f = t.profile.letterFrame;
  /** Inside a sentence the name of a field begins small, but not in German. The euro already stands in the sentence. */
  const label = (gap: GapId) => {
    const text = (gap === "address" ? f.address : f.gaps[gap]).replace(" (€)", "");
    return language === "de" ? text : text.charAt(0).toLocaleLowerCase(language) + text.slice(1);
  };
  return (
    <>
      {piecesOf(line, values).map(({ gap, text }, i) => gap ? (
        <button
          key={i}
          type="button"
          onClick={() => onGap(gap)}
          className={cn(
            "inline rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            text ? "break-words font-medium text-primary" : "border-b border-dashed border-muted-foreground text-muted-foreground hover:border-primary hover:text-primary",
          )}
        >
          {text || label(gap)}
        </button>
      ) : <Fragment key={i}>{text}</Fragment>)}
    </>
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
