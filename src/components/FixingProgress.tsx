import { useEffect, useState } from "react";
import { useLanguage } from "@/i18n/LanguageContext";

interface FixingProgressProps {
  /** The part that is really done, from 0 to 1. */
  progress: number;
}

const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** Shows that work goes on: how much is done, for how long it has been running, and after a while why it takes long. */
export const FixingProgress = ({ progress }: FixingProgressProps) => {
  const { t } = useLanguage();
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const isKnown = progress > 0;
  const percent = Math.round(progress * 100);
  return (
    <div className="mt-4">
      <div
        role="progressbar"
        aria-valuenow={isKnown ? percent : undefined}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t.editor.fixing}
        className="relative h-2 overflow-hidden rounded-full bg-foreground/10"
      >
        {isKnown
          ? <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${percent}%` }} />
          : <div className="fixing-run absolute inset-y-0 start-0 w-1/3 rounded-full bg-primary" />}
      </div>
      <p className="mt-2 flex justify-between gap-3 text-sm tabular-nums text-muted-foreground">
        <span>{isKnown ? `${percent}%` : ""}</span>
        <span>{minutes(seconds)}</span>
      </p>
      <p aria-live="polite" className="mt-1 text-sm text-muted-foreground">{seconds >= 8 ? t.editor.takesLong : ""}</p>
    </div>
  );
};
