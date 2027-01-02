import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Copy, Download, Loader2, Pencil, RotateCw } from "lucide-react";
import { toast } from "sonner";
import LimitDialog, { type LimitKind } from "@/components/editor/LimitDialog";
import { Button } from "@/components/ui/button";
import { bulgarianDay, DAY_FIELDS, DOCUMENTS, fill, piecesOf, SITUATION_IDS, SITUATIONS, type DocumentId, type GapId, type SituationId, type Values } from "@/content/situations";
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

/**
 * A Bulgarian letter that is ready for a situation, or a frame around the own text, which becomes Bulgarian.
 * The sheet is the form: everything is written where it stands in the letter, and its back says what the letter means.
 */
const LetterFrame = ({ name: accountName, email, userId }: { name: string; email?: string; userId: string }) => {
  const { t, language } = useLanguage();
  const f = t.profile.letterFrame;
  const field = useRef<HTMLTextAreaElement>(null);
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
  /** The back of the sheet is up. */
  const [turned, setTurned] = useState(false);
  /** Name, address or phone is being written: then the line under the sheet says where they are kept. */
  const [inDetails, setInDetails] = useState(false);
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
  const hasAddressLine = !!ready && !lines.some((line) => line.includes("{address}"));
  const contacts = isFormal ? [hasAddressLine && address.trim() && `Адрес: ${address.trim()}`, phone.trim() && `Тел.: ${phone.trim()}`, email && `Имейл: ${email}`].filter(Boolean) : [];
  const meaningLines = situation ? f.situations[situation].lines.map((line) => piecesOf(line, allValues, f.documents).map((piece) => piece.text || (piece.gap ? "…" : "")).join("")) : meaning && isDone ? [meaning.text] : [];
  const isTurned = turned && meaningLines.length > 0;
  const note = inDetails ? f.mineNote : situation ? f.situations[situation].hint : "";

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
    setTurned(false);
  };

  const setValue = (gap: GapId, value: string) => {
    // The first situation is open from the start, so it counts only when somebody uses it.
    if (situation) visitAction(`ready-${situation}`);
    if (gap === "address") setAddress(value);
    else setValues((known) => ({ ...known, [gap]: value }));
    setCopied(false);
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

  const choose = (next: string) => {
    if (next in SITUATIONS) return chooseSituation(next as SituationId);
    setReader(next as Reader);
    chooseSituation(null);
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
    } catch {
      toast.error(t.errors.generic);
    }
  };

  const line = (text: string) => <Line line={text} values={allValues} onChange={setValue} onDetails={setInDetails} />;

  return (
    <div className="max-w-[22rem]">
      <div className="relative">
        <select
          aria-label={f.topic}
          value={situation ?? reader}
          disabled={working}
          onChange={(event) => choose(event.target.value)}
          className="h-11 w-full cursor-pointer appearance-none truncate rounded-lg border border-border bg-card pe-10 ps-4 text-base font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {SITUATION_IDS.map((id) => <option key={id} value={id}>{f.situations[id].name}</option>)}
          {READERS.map((key) => <option key={key} value={key}>{f.own}: {f[key]}</option>)}
        </select>
        <ChevronDown aria-hidden="true" className="pointer-events-none absolute end-3.5 top-3.5 h-4 w-4 text-muted-foreground" />
      </div>

      <div className="sheet mt-4" data-turned={isTurned}>
        <div lang="bg" dir="ltr" {...hidden(isTurned)} className="rounded-md border border-border bg-card px-6 py-6 text-left shadow-card-premium">
          {ready ? (
            <>
              {ready.to && <p className="mb-3 font-medium">{line(ready.to)}</p>}
              <p>{greeting}</p>
              <div className="my-3 space-y-2">
                {ready.lines.map((text) => <p key={text} className="text-pretty">{line(text)}</p>)}
              </div>
            </>
          ) : (
            <>
              {ownTo && <p className="mb-3 font-medium">{ownTo}</p>}
              {!hasGreeting && <p>{greeting}</p>}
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
                className={cn("my-3 block w-full resize-none overflow-hidden rounded-sm bg-transparent outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-card", working && "animate-pulse")}
              />
            </>
          )}
          <p className="text-pretty">{closing}</p>
          <div className="relative mt-4 min-h-24 pe-24">
            {hasDate && <p className="mb-3">{date}</p>}
            <p>{end}</p>
            <div className={cn("font-semibold", name.length > MAX_NAME ? "text-base" : "text-lg")}>
              <Gap label={f.fullName} max={60} value={fullName} onChange={setFullName} onDetails={setInDetails} onLeave={() => { if (!fullName.trim()) setFullName(accountName); }} isPlain />
            </div>
            {(isComplete || isDone) && <Stamp key={situation ?? "own"} name={name} />}
          </div>
          {isFormal && (
            <div className="mt-2 space-y-1 text-base text-muted-foreground md:text-sm">
              {hasAddressLine && <p>Адрес: <Gap label={f.address} max={120} value={address} onChange={setAddress} onDetails={setInDetails} /></p>}
              <p>Тел.: <Gap label={f.phone} max={25} mode="tel" value={phone} onChange={setPhone} onDetails={setInDetails} /></p>
              {email && <p className="break-all">Имейл: {email}</p>}
            </div>
          )}
        </div>
        <div {...hidden(!isTurned)} lang={meaning && !situation ? meaning.language : language} dir={LANGUAGES[meaning && !situation ? meaning.language : language].dir} className="space-y-3 overflow-y-auto rounded-md border border-border bg-accent px-6 py-6 shadow-card-premium">
          <p className="font-semibold">{situation ? f.meaning : t.editor.readBack.title}</p>
          {meaningLines.map((text) => <p key={text} className="whitespace-pre-wrap break-words">{text}</p>)}
        </div>
      </div>

      {meaningLines.length > 0 && (
        <button type="button" aria-pressed={isTurned} onClick={() => setTurned(!isTurned)} className="mt-3 flex items-center gap-1.5 rounded-sm text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <RotateCw aria-hidden="true" className={cn("h-4 w-4 transition-transform duration-500", isTurned && "rotate-180")} /> {situation ? f.meaning : t.editor.readBack.title}
        </button>
      )}
      {note && <p aria-live="polite" className="mt-3 text-pretty text-sm text-muted-foreground">{note}</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        {ready || isDone ? (
          <Button onClick={download}><Download aria-hidden="true" /> {f.word}</Button>
        ) : (
          <Button disabled={!body.trim() || working} onClick={make}>
            {working && <Loader2 className="animate-spin" aria-hidden="true" />} {working ? t.editor.fixing : f.make}
          </Button>
        )}
        <Button variant="outline" size="icon" disabled={working} onClick={copy} aria-label={copied ? t.editor.copied : t.buttons.copy} title={t.buttons.copy}>
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </Button>
        {ready && <Button variant="outline" size="icon" onClick={openForChanges} aria-label={f.edit} title={f.edit}><Pencil aria-hidden="true" /></Button>}
      </div>
      <span role="status" className="sr-only">{copied && t.editor.copied}</span>
      <LimitDialog kind={limit} onClose={() => setLimit(null)} />
    </div>
  );
};

/** The side that is turned away cannot be reached. The types of React 18 do not know the attribute yet. */
const hidden = (isHidden: boolean) => (isHidden ? { inert: "" } : {});

/** Enter goes to the next empty place of the letter, so that it can be filled in without the mouse. */
const goOn = (event: KeyboardEvent<HTMLElement>) => {
  if (event.key !== "Enter" || event.nativeEvent.isComposing || event.currentTarget instanceof HTMLSelectElement) return;
  event.preventDefault();
  const places = [...(event.currentTarget.closest(".sheet")?.querySelectorAll<HTMLInputElement>("[data-gap]") ?? [])];
  const at = places.indexOf(event.currentTarget as HTMLInputElement);
  const next = [...places.slice(at + 1), ...places.slice(0, at)].find((place) => !place.value);
  if (next) next.focus();
  else event.currentTarget.blur();
};

interface GapProps {
  label: string;
  /** What stands there while it is empty. */
  hint?: string;
  value: string;
  /** How the value is written in the letter, when that is different. */
  shown?: string;
  max?: number;
  mode?: "text" | "decimal" | "tel" | "date";
  options?: Record<string, string>;
  /** The full stop of the sentence. It follows the last word, also when that stands in the next line. */
  mark?: string;
  /** Without a line under it. */
  isPlain?: boolean;
  onChange: (value: string) => void;
  onLeave?: () => void;
  onDetails?: (isIn: boolean) => void;
}

/** A place in the letter that is written in directly. The field itself is see-through and lies over the words, so they break into lines like the rest. */
const Gap = ({ label, hint = label, value, shown = value, max, mode = "text", options, mark, isPlain, onChange, onLeave, onDetails }: GapProps) => {
  const { language } = useLanguage();
  /** A day typed with the keyboard needs the field of the browser. */
  const [typing, setTyping] = useState(false);
  const common = {
    "data-gap": true, "aria-label": label, value,
    onFocus: () => onDetails?.(true),
    onBlur: () => { setTyping(false); onDetails?.(false); onLeave?.(); },
  };
  const place = "absolute inset-0 h-full w-full cursor-pointer";
  return (
    <span className={cn("relative inline-block max-w-full rounded-sm align-bottom focus-within:ring-2 focus-within:ring-ring", typing && "min-w-36")}>
      <span aria-hidden="true" className={cn("block whitespace-pre-wrap break-words", typing && "invisible")}>
        <span
          lang={value ? undefined : language}
          className={value ? cn(!isPlain && "font-medium text-primary") : "border-b border-dashed border-muted-foreground text-muted-foreground"}
        >
          {/* A space at the end would not count for the width. */}
          {(shown || hint).replace(/ $/, "\u00a0")}
        </span>
        {mark}
      </span>
      {options ? (
        <select {...common} onChange={(event) => onChange(event.target.value)} className={cn(place, "opacity-0")}>
          <option value="" />
          {Object.entries(options).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      ) : mode === "date" ? (
        <input
          {...common}
          type="date"
          onChange={(event) => onChange(event.target.value)}
          onClick={(event) => { try { event.currentTarget.showPicker(); } catch { setTyping(true); } }}
          onKeyDown={(event) => { if (/^[\d]$/.test(event.key)) setTyping(true); goOn(event); }}
          className={cn(place, "bg-transparent text-foreground outline-none dark:[color-scheme:dark]", !typing && "opacity-0")}
        />
      ) : (
        <textarea
          {...common}
          rows={1}
          inputMode={mode === "text" ? undefined : mode}
          maxLength={max}
          onChange={(event) => onChange(event.target.value.replace(/\s*\n\s*/g, " "))}
          onKeyDown={goOn}
          className={cn("absolute inset-0 block h-full w-full resize-none overflow-hidden break-words bg-transparent text-transparent caret-foreground outline-none", value && !isPlain && "font-medium")}
        />
      )}
    </span>
  );
};

/** A sentence with its gaps. An empty gap says what belongs there. */
const Line = ({ line, values, onChange, onDetails }: { line: string; values: Values; onChange: (gap: GapId, value: string) => void; onDetails: (isIn: boolean) => void }) => {
  const { t, language } = useLanguage();
  const f = t.profile.letterFrame;
  /** Inside a sentence the name of a field begins small, but not in German. The euro already stands in the sentence. */
  const small = (label: string) => {
    const text = label.replace(" (€)", "");
    return language === "de" ? text : text.charAt(0).toLocaleLowerCase(language) + text.slice(1);
  };
  const pieces = piecesOf(line, values);
  /** The full stop stays with the gap before it. */
  const mark = (text = "") => text.match(/^[.,?]/)?.[0] ?? "";
  return (
    <>
      {pieces.map(({ gap, text }, i) => {
        if (!gap) return <Fragment key={i}>{i ? text.slice(mark(text).length) : text}</Fragment>;
        const label = gap === "address" ? f.address : f.gaps[gap];
        return (
          <Gap
            key={i}
            label={label}
            hint={small(label)}
            value={values[gap] ?? ""}
            shown={text}
            mark={mark(pieces[i + 1]?.text)}
            max={gap === "address" ? 120 : MAX_FIELD}
            mode={DAY_FIELDS.includes(gap) ? "date" : gap === "deposit" || gap === "amount" ? "decimal" : "text"}
            options={gap === "document" ? f.documents : undefined}
            onChange={(value) => onChange(gap, value)}
            onDetails={gap === "address" ? onDetails : undefined}
          />
        );
      })}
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
