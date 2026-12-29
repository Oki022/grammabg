import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/LanguageContext";

/** The stamp has room for this many letters. A longer name gives its first part. */
const MAX_NAME = 15;

/** The last lines of a Bulgarian letter with the own name and the date of today, ready to copy. The stamp comes down on them. */
const LetterEnd = ({ name }: { name: string }) => {
  const { t } = useLanguage();
  const paper = useRef<HTMLDivElement>(null);
  /** Every change stamps again. 0 = not seen yet. */
  const [stamped, setStamped] = useState(0);
  const [copied, setCopied] = useState(false);
  const now = new Date();
  const date = `${String(now.getDate()).padStart(2, "0")}.${String(now.getMonth() + 1).padStart(2, "0")}.${now.getFullYear()} г.`;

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

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${date}\n\nС уважение,\n${name}`);
      setCopied(true);
      setStamped((times) => times + 1);
    } catch {
      toast.error(t.errors.generic);
    }
  };

  return (
    <div className="max-w-[19rem]">
      <div ref={paper} className="relative overflow-hidden rounded-b-md border border-t-0 border-border bg-card px-6 pb-7 shadow-card-premium">
        {/* The letter above the last lines fades out at the top. */}
        <div aria-hidden="true" className="space-y-2.5 pb-6 pt-5 [mask-image:linear-gradient(transparent,black)]">
          {["100%", "94%", "98%", "56%"].map((width) => <div key={width} className="h-1.5 rounded-full bg-foreground/10" style={{ width }} />)}
        </div>
        <div lang="bg" dir="ltr" className="text-left">
          <p>{date}</p>
          <p className="mt-4">С уважение,</p>
          <p className={`break-words pe-28 font-semibold ${name.length > MAX_NAME ? "text-sm" : "text-lg"}`}>{name}</p>
        </div>
        {stamped > 0 && <Stamp key={stamped} name={name} />}
      </div>
      <p className="mt-4 text-pretty text-muted-foreground">{t.profile.letterEnd}</p>
      <Button variant="outline" className="mt-3" onClick={copy}>
        {copied ? <Check className="me-1 h-4 w-4" aria-hidden="true" /> : <Copy className="me-1 h-4 w-4" aria-hidden="true" />}
        <span aria-live="polite">{copied ? t.editor.copied : t.buttons.copy}</span>
      </Button>
    </div>
  );
};

const Stamp = ({ name }: { name: string }) => {
  const short = name.length > MAX_NAME ? name.split(/\s+/)[0].slice(0, MAX_NAME) : name;
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" className="stamp pointer-events-none absolute bottom-3 right-3 h-28 w-28 text-primary">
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

export default LetterEnd;
