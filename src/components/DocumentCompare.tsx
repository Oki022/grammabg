import { useEffect, useRef, useState } from "react";
import { ChevronsLeftRight } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";

/** A sample offer: what was in the Word file and what came back. */
const DOC = {
  title: "Оферта № 24",
  rows: [
    [["Монтаж"], "480 €"],
    [["Материяли", "Материали"], "215 €"],
    [["Общо"], "695 €"],
  ],
  lines: [
    [["Срока", "Срокът"], " за изпълнение е десет дни. ", ["Аванса", "Авансът"]],
    ["е 200 €."],
    [["Незнам", "Не знам"], " дали ", "*цената", " ще се промени, но"],
    ["ще ви се обадя утре."],
  ],
} as const;

const Word = ({ pair, fixed }: { pair: readonly string[]; fixed: boolean }) => {
  if (pair.length === 1) return <>{pair[0]}</>;
  return fixed ? (
    <span className="rounded-sm bg-[#cdf3df] text-[#0a5f38]">{pair[1]}</span>
  ) : (
    <span className="rounded-sm bg-[#fde0de] text-[#b3261e]">{pair[0]}</span>
  );
};

/** A sheet of paper stays white in both themes. */
const Sheet = ({ fixed }: { fixed: boolean }) => (
  <div className="flex h-full flex-col bg-white px-[7%] py-[6%] text-[clamp(12px,3.55vw,17px)] leading-[1.75] text-[#17231d] md:text-[clamp(13px,1.25vw,17px)]">
    <div className="flex items-start justify-between">
      <svg viewBox="0 0 48 40" className="h-10 w-12" aria-hidden="true">
        <path d="M4 20 24 4l20 16" fill="none" stroke="#1d4f91" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M11 22v14h26V22" fill="none" stroke="#1d4f91" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M21 36V25h7v11" fill="#e0a526" />
      </svg>
      <p className="font-bold">{DOC.title}</p>
    </div>
    <table className="mt-[6%] w-full border-collapse">
      <tbody>
        {DOC.rows.map(([name, price]) => (
          <tr key={price} className="last:font-bold">
            <td className="border border-[#c5cfc9] px-3 py-1"><Word pair={name} fixed={fixed} /></td>
            <td className="w-[32%] border border-[#c5cfc9] px-3 py-1 text-right tabular-nums">{price}</td>
          </tr>
        ))}
      </tbody>
    </table>
    <div className="mt-[6%]">
      {DOC.lines.map((line, i) => (
        <p key={i} className="whitespace-nowrap">
          {line.map((piece, k) =>
            typeof piece !== "string" ? <Word key={k} pair={piece} fixed={fixed} />
              : piece.startsWith("*") ? <strong key={k}>{piece.slice(1)}</strong>
              : <span key={k}>{piece}</span>,
          )}
        </p>
      ))}
    </div>
    <svg viewBox="0 0 150 48" className="ml-auto mt-auto h-12 w-36" aria-hidden="true">
      <path
        d="M6 34C16 8 27 4 26 18S12 44 22 38 38 14 44 20s-7 18 1 15 9-15 14-12-4 14 3 12 10-13 15-11 0 12 7 9 13-14 18-9-3 13 5 10 14-9 27-12"
        fill="none" stroke="#1b3f8f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
      />
    </svg>
  </div>
);

const REST = 48;

/** One Word file before and after. Dragging the line shows that only the wrong words change. */
const DocumentCompare = ({ onSample }: { onSample?: () => void }) => {
  const { t } = useLanguage();
  const [at, setAt] = useState(REST);
  const frame = useRef<HTMLDivElement>(null);
  const touched = useRef(false);

  // The line moves once by itself when it comes into view, so it is clear that it can be dragged.
  useEffect(() => {
    const element = frame.current;
    if (!element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      const step = (now: number) => {
        if (touched.current) return;
        const p = Math.min(1, (now - start) / 2200);
        setAt(REST + Math.sin(p * Math.PI * 2) * 34 * (1 - p * 0.35));
        if (p < 1) raf = requestAnimationFrame(step);
        else setAt(REST);
      };
      raf = requestAnimationFrame(step);
    }, { threshold: 0.6 });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section className="border-y border-border bg-card">
      <div className="page-width grid items-center gap-10 py-16 md:grid-cols-[5fr_7fr] md:gap-16 md:py-24">
        <div className="max-w-xl">
          <h2 className="text-balance font-display text-3xl font-bold tracking-tight md:text-4xl">{t.document.title}</h2>
          <dl className="mt-6 space-y-5">
            {t.document.facts.map(({ title, text }) => (
              <div key={title}>
                <dt className="text-lg font-semibold">{title}</dt>
                <dd className="mt-1 text-pretty leading-relaxed text-muted-foreground">{text}</dd>
              </div>
            ))}
          </dl>
          {onSample && (
            <button
              type="button"
              onClick={onSample}
              className="mt-6 font-semibold text-primary underline decoration-primary/40 underline-offset-4 transition-colors hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t.document.cta}
            </button>
          )}
        </div>

        <figure className="w-full max-w-[560px] md:ms-auto">
          <div
            ref={frame}
            dir="ltr"
            className="relative aspect-[10/11] overflow-hidden rounded-lg shadow-[0_1px_2px_rgb(10_40_25/0.12),0_18px_50px_-20px_rgb(10_40_25/0.35)] ring-1 ring-black/10 sm:aspect-[10/9.4]"
          >
            <Sheet fixed />
            <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }} aria-hidden="true">
              <Sheet fixed={false} />
            </div>
            <span className="absolute bottom-3 left-3 rounded-md bg-[#17231d] px-2 py-0.5 text-xs font-semibold text-white" style={{ opacity: at > 22 ? 1 : 0 }}>{t.document.before}</span>
            <span className="absolute bottom-3 right-3 rounded-md bg-[#127a49] px-2 py-0.5 text-xs font-semibold text-white" style={{ opacity: at < 78 ? 1 : 0 }}>{t.document.after}</span>
            <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-[#127a49]" style={{ left: `${at}%` }}>
              <span className="absolute left-1/2 top-[78%] grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#127a49] text-white shadow-lg">
                <ChevronsLeftRight className="h-5 w-5" />
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(at)}
              aria-label={t.document.compare}
              onPointerDown={() => { touched.current = true; }}
              onKeyDown={() => { touched.current = true; }}
              onChange={(ev) => { touched.current = true; setAt(Number(ev.target.value)); }}
              className="compare-range absolute inset-0 h-full w-full cursor-ew-resize"
            />
          </div>
          <figcaption className="mt-4 text-sm text-muted-foreground">
            {t.document.drag}
          </figcaption>
        </figure>
      </div>
    </section>
  );
};

export default DocumentCompare;
