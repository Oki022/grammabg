import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/i18n/LanguageContext";
import { PHONE_KEY } from "@/lib/device";
import { cn } from "@/lib/utils";

/** The stamp has room for this many letters. A longer name gives its first part. */
const MAX_NAME = 15;

/** The letter itself is always Bulgarian, whatever the language of the site. */
const FRAMES = {
  office: { greeting: "Уважаеми госпожи и господа,", closing: "Моля да ми отговорите писмено.", end: "С уважение,", isFormal: true },
  company: { greeting: "Здравейте,", closing: "При въпроси съм на разположение.", end: "Поздрави,", isFormal: true },
  friend: { greeting: "Здравей,", closing: "Благодаря ти предварително.", end: "Поздрави,", isFormal: false },
};
type Reader = keyof typeof FRAMES;
const READERS = Object.keys(FRAMES) as Reader[];

/** The first and the last lines of a Bulgarian letter for the chosen reader, ready to copy. The stamp comes down on them. */
const LetterFrame = ({ name, email }: { name: string; email?: string }) => {
  const { t } = useLanguage();
  const f = t.profile.letterFrame;
  const paper = useRef<HTMLDivElement>(null);
  const [reader, setReader] = useState<Reader>("office");
  const [phone, setPhone] = useState(() => localStorage.getItem(PHONE_KEY) ?? "");
  /** Every change stamps again. 0 = not seen yet. */
  const [stamped, setStamped] = useState(0);
  const [copied, setCopied] = useState(false);
  const now = new Date();
  const date = `${String(now.getDate()).padStart(2, "0")}.${String(now.getMonth() + 1).padStart(2, "0")}.${now.getFullYear()} г.`;

  const { greeting, closing, end, isFormal } = FRAMES[reader];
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

  const copy = async () => {
    const signature = [end, name, ...contacts].join("\n");
    try {
      await navigator.clipboard.writeText([greeting, "", closing, ...(reader === "office" ? [date] : []), signature].join("\n\n"));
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
        <p>{greeting}</p>
        {/* The place of the own text. */}
        <div aria-hidden="true" className="space-y-2.5 py-5">
          {["100%", "94%", "56%"].map((width) => <div key={width} className="h-1.5 rounded-full bg-foreground/10" style={{ width }} />)}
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

      {isFormal && (
        <label className="mt-4 block text-sm font-medium">
          {f.phone}
          <Input type="tel" dir="ltr" autoComplete="tel" maxLength={25} value={phone} onChange={(event) => savePhone(event.target.value)} className="mt-1.5" />
          <span className="mt-1.5 block font-normal text-muted-foreground">{f.phoneNote}</span>
        </label>
      )}
      <Button variant="outline" className="mt-4" onClick={copy}>
        {copied ? <Check className="me-1 h-4 w-4" aria-hidden="true" /> : <Copy className="me-1 h-4 w-4" aria-hidden="true" />}
        <span aria-live="polite">{copied ? t.editor.copied : t.buttons.copy}</span>
      </Button>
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
