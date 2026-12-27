import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/i18n/LanguageContext";
import { cn } from "@/lib/utils";
import type { LetterScene } from "./letterScene";

/** The letters that make people stop when they write Bulgarian, each with a word and the color of what it means. */
const LETTERS = [
  { letter: "Ъ", word: "България", color: "text-[#a80f1c] dark:text-[#ff8a8a]" },
  { letter: "Щ", word: "къща", color: "text-[#a34a22] dark:text-[#ec9a72]" },
  { letter: "Я", word: "ябълка", color: "text-[#b51c23] dark:text-[#ff8a8a]" },
  { letter: "Ж", word: "живот", color: "text-[#4f7412] dark:text-[#a9d65c]" },
  { letter: "Ю", word: "ключ", color: "text-[#86610f] dark:text-[#eac468]" },
];

/** A solid Bulgarian letter that follows the mouse. A click turns it into the next one. Only on screens with room for it. */
const LetterToy = () => {
  const { t, language } = useLanguage();
  const [index, setIndex] = useState(0);
  const [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const shadow = useRef<HTMLSpanElement>(null);
  const scene = useRef<LetterScene>();
  const { letter, word, color } = LETTERS[index];
  const shown = useRef(letter);
  shown.current = letter;
  const [start, end] = word.split(new RegExp(`${letter}(.*)`, "i"));
  const meaning = t.faq.letter.meanings[index];

  // The three-dimensional part is loaded when the visitor comes near it. Without it the flat letter stays.
  useEffect(() => {
    let gone = false;
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      import("./letterScene").then(({ createLetterScene }) => {
        if (gone || !canvas.current || !shadow.current) return;
        scene.current = createLetterScene(canvas.current, shadow.current, shown.current);
        setReady(true);
      }).catch(() => undefined);
    }, { rootMargin: "500px" });
    near.observe(canvas.current!);
    return () => {
      gone = true;
      near.disconnect();
      scene.current?.dispose();
    };
  }, []);

  const turn = () => {
    const following = (index + 1) % LETTERS.length;
    setIndex(following);
    scene.current?.show(LETTERS[following].letter);
  };

  return (
    <button
      type="button"
      onClick={turn}
      aria-label={t.faq.letter.hint}
      className="group mt-6 hidden w-full max-w-[320px] cursor-pointer select-none flex-col items-center rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:flex"
    >
      <span className="relative block aspect-square w-full">
        <span
          ref={shadow}
          className="absolute inset-x-[22%] bottom-[7%] h-[7%] rounded-[50%] bg-[radial-gradient(closest-side,rgb(4_40_24/0.38),transparent)] dark:bg-[radial-gradient(closest-side,rgb(0_0_0/0.7),transparent)]"
        />
        {!ready && <span lang="bg" className={cn("absolute inset-0 grid place-items-center text-[170px] font-bold leading-none", color)}>{letter}</span>}
        <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 h-full w-full" />
      </span>
      <span key={word} className="animate-fade-in-up text-lg">
        <span lang="bg" className="font-semibold">{start}<span className={color}>{word.charAt(start.length)}</span>{end}</span>
        {meaning && <span className="text-muted-foreground"> · {meaning}</span>}
      </span>
      <span lang={language} className="mt-1 text-sm text-muted-foreground">{t.faq.letter.hint}</span>
    </button>
  );
};

export default LetterToy;
