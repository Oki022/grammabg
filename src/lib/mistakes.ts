import type { HistoryItem } from "@/lib/history";
import { diffTexts, type ChangeKind } from "@/lib/textDiff";

/** One word the user wrote wrong, with the corrected sentence around it. */
export interface Mistake {
  id: string;
  original: string;
  corrected: string;
  kind: ChangeKind;
  before: string;
  after: string;
  /** How many times it came up. */
  times: number;
}

type Pair = Pick<HistoryItem, "original" | "corrected">;

/** Mistakes that many people make in Bulgarian. They stand in the pile until there are the user's own. */
export const COMMON_MISTAKES: Pair[] = [
  { original: "Незнам кога ще дойда.", corrected: "Не знам кога ще дойда." },
  { original: "Срока изтича в петък.", corrected: "Срокът изтича в петък." },
  { original: "Вчера подписах договорът.", corrected: "Вчера подписах договора." },
  { original: "Моля обадете се в понеделник.", corrected: "Моля, обадете се в понеделник." },
  { original: "Надявам се че сте добре.", corrected: "Надявам се, че сте добре." },
  { original: "Материялите са доставени.", corrected: "Материалите са доставени." },
  { original: "По добре е да изчакаме.", corrected: "По-добре е да изчакаме." },
  { original: "Офертата е валидна до края на Април.", corrected: "Офертата е валидна до края на април." },
  { original: "Извинете за безпокойствието.", corrected: "Извинете за безпокойството." },
  { original: "Въпреки че вали ще тръгнем.", corrected: "Въпреки че вали, ще тръгнем." },
  { original: "Имайте впредвид новия адрес.", corrected: "Имайте предвид новия адрес." },
  { original: "Изпращам Ви фактората.", corrected: "Изпращам Ви фактурата." },
];

/** A replaced or added expression is the taste of the corrector. Nobody can be asked to guess it. */
const CAN_BE_PRACTISED: ChangeKind[] = ["punctuation", "case", "spacing", "fullArticle", "shortArticle", "ending", "spelling"];
const MAX_WORD = 24;
const MAX_CONTEXT = 70;

const SENTENCE_END = /[.!?…]\s|\n/g;

/** The text before a word, back to the start of its sentence or a few words of it. */
const contextBefore = (text: string) => {
  const ends = [...text.matchAll(SENTENCE_END)];
  const last = ends[ends.length - 1];
  const sentence = last ? text.slice(last.index + last[0].length) : text;
  return sentence.length > MAX_CONTEXT ? `…${sentence.slice(-MAX_CONTEXT).replace(/^\S*/, "")}` : sentence;
};

const contextAfter = (text: string) => {
  const end = /[.!?…](?=\s|$)|\n/.exec(text);
  const sentence = end ? text.slice(0, end.index + 1).trimEnd() : text;
  return sentence.length > MAX_CONTEXT ? `${sentence.slice(0, MAX_CONTEXT).replace(/\S*$/, "")}…` : sentence;
};

/** With a missing comma the word itself is right. Alone in the pile it would only confuse. */
const looksWrong = ({ original, corrected }: Mistake) => {
  const letters = (text: string) => text.replace(/[.,;:!?…()"“”„«»]/g, "").replace(/\s+/g, " ").trim();
  return letters(original) !== letters(corrected);
};

/** The words to practise, the most frequent first. Missing marks come only when there is nothing else. */
export const findMistakes = (texts: Pair[]): Mistake[] => {
  const found = new Map<string, Mistake>();
  for (const { original, corrected } of texts) {
    const { corrected: parts, rewritten } = diffTexts(original, corrected);
    if (rewritten) continue;
    let at = 0;
    for (const { text, change } of parts) {
      const start = at;
      at += text.length;
      if (!change || !CAN_BE_PRACTISED.includes(change.kind)) continue;
      let wrong = change.original;
      let word = change.corrected.replace(/\s+/g, " ");
      // A mark that both have at the end belongs to the sentence, not to the mistake.
      const mark = /[.,;:!?…)"“”]$/.exec(word)?.[0] ?? "";
      const isShared = mark !== "" && wrong.endsWith(mark);
      if (isShared) { wrong = wrong.slice(0, -1); word = word.slice(0, -1); }
      if (Math.max(wrong.length, word.length) > MAX_WORD || /\d|@/.test(wrong + word)) continue;
      const id = `${wrong}→${word}`;
      const known = found.get(id);
      if (known) { known.times++; continue; }
      // The sentence can end with the word itself.
      const isLast = /[.!?…]$/.test(change.corrected);
      found.set(id, {
        id, original: wrong, corrected: word, kind: change.kind, times: 1,
        before: contextBefore(corrected.slice(0, start)),
        after: (isShared ? mark : "") + (isLast ? "" : contextAfter(corrected.slice(at))),
      });
    }
  }
  const all = [...found.values()].sort((a, b) => b.times - a.times);
  const visible = all.filter(looksWrong);
  return visible.length ? visible : all;
};

/** Spaces, quotation marks and dashes that look the same count as the same. */
const normalize = (text: string) =>
  text.trim().replace(/\s+/g, " ").replace(/["“”„«»]/g, '"').replace(/[‐‑–—]/g, "-").replace(/[’‘]/g, "'");
export const isRight = (answer: string, mistake: Mistake) => normalize(answer) === normalize(mistake.corrected);

const LEARNED_KEY = "grammabg-learned";

export const readLearned = (): ReadonlySet<string> => {
  try {
    const saved = JSON.parse(localStorage.getItem(LEARNED_KEY) ?? "[]");
    return new Set(Array.isArray(saved) ? saved : []);
  } catch {
    return new Set();
  }
};
export const saveLearned = (ids: ReadonlySet<string>) => localStorage.setItem(LEARNED_KEY, JSON.stringify([...ids]));
