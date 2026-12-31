import { homePath, type Language } from "../../i18n/languages";
import { en } from "./en";
import { ru } from "./ru";
import { tr } from "./tr";
import { uk } from "./uk";

/**
 * Ready Bulgarian letters, explained in the language of the people who need them. The Bulgarian lines are the same
 * for every language; each language has its own addresses, because people search in their own words.
 * A new letter or language also needs its address in vercel.json. The build stops when one is missing.
 */
export type LetterId = "request" | "job" | "offer" | "landlord";
export const LETTER_IDS: LetterId[] = ["request", "job", "offer", "landlord"];

/** The words in square brackets are the ones to replace. An empty line separates the parts. */
export const BULGARIAN: Record<LetterId, { lines: string[]; phrases: string[] }> = {
  request: {
    lines: [
      "До кмета на община [град]",
      "МОЛБА",
      "от [име и фамилия], адрес: [адрес], телефон: [телефон]",
      "Уважаеми господин Кмет,",
      "Моля да бъде поправено уличното осветление на ул. „[улица]“ пред № [номер].",
      "Лампата не свети от [дата] и вечер улицата е тъмна.",
      "Прилагам снимка.",
      "Моля да ме уведомите писмено за предприетите действия.",
      "С уважение,",
      "[име и фамилия]",
      "[дата], подпис: ............",
    ],
    phrases: [
      "Моля да ми бъде издадено удостоверение за [вид удостоверение].",
      "Прилагам следните документи:",
      "Моля да получа отговора на имейл [имейл].",
    ],
  },
  job: {
    lines: [
      "Тема: Кандидатура за [длъжност]",
      "Здравейте,",
      "Кандидатствам за позицията „[длъжност]“, обявена в [сайт].",
      "Имам [брой] години опит като [професия].",
      "Майчиният ми език е [език], а български говоря на ниво [ниво].",
      "Мога да започна от [дата].",
      "Прилагам автобиографията си.",
      "Ще се радвам да се срещнем за разговор.",
      "С уважение,",
      "[име и фамилия]",
      "[телефон]",
    ],
    phrases: [
      "Имам разрешение за работа в България.",
      "Търся работа на пълен работен ден.",
      "Имам шофьорска книжка категория В.",
    ],
  },
  offer: {
    lines: [
      "Тема: Оферта за [услуга]",
      "Уважаема госпожо [фамилия],",
      "Благодаря Ви за запитването от [дата].",
      "Предлагам Ви следното:",
      "[услуга или стока], [количество], цена [сума] евро без ДДС.",
      "Срокът за изпълнение е [брой] работни дни.",
      "Плащането е по банков път: 50% аванс и 50% след приемане на работата.",
      "Офертата е валидна до [дата].",
      "При въпроси съм на Ваше разположение.",
      "С уважение,",
      "[име и фамилия], [фирма]",
    ],
    phrases: [
      "Цената включва материалите и труда.",
      "Транспортът е за наша сметка.",
      "Издаваме фактура.",
    ],
  },
  landlord: {
    lines: [
      "Здравейте, госпожо [фамилия],",
      "Пиша Ви за апартамента на ул. „[улица]“ № [номер].",
      "От [дата] бойлерът не работи и нямаме топла вода.",
      "Моля Ви да изпратите техник до [дата].",
      "Ако Ви е по-удобно, аз ще намеря техник, а сумата ще приспаднем от наема.",
      "Удобно ми е всеки ден след [час] часа.",
      "Моля да ми отговорите писмено.",
      "С уважение,",
      "[име и фамилия]",
    ],
    phrases: [
      "Желая да прекратя договора за наем от [дата].",
      "Моля да ми върнете депозита в размер на [сума] евро.",
      "Кога мога да предам ключовете?",
    ],
  },
};

/** The beginnings and endings that every letter needs. They stand on the list of letters. */
export const BASICS = [
  "Уважаема госпожо [фамилия],",
  "Уважаеми господин [фамилия],",
  "Уважаеми госпожи и господа,",
  "Здравейте,",
  "Благодаря Ви предварително.",
  "С уважение,",
];

export interface Letter {
  slug: string;
  title: string;
  description: string;
  heading: string;
  intro: string;
  /** One translation for each Bulgarian line and phrase, in the same order. */
  lines: string[];
  phrases: string[];
  tips: string[];
  questions: { q: string; a: string }[];
  /** The same letter in the reader's language, to be changed in the editor. */
  draft: string;
}

export interface LetterTexts {
  slug: string;
  title: string;
  description: string;
  heading: string;
  intro: string;
  all: string;
  letterHeading: string;
  brackets: string;
  copy: string;
  copied: string;
  ownTitle: string;
  ownText: string;
  ownButton: string;
  phrases: string;
  tips: string;
  more: string;
  questions: string;
  /** One meaning for each line of BASICS, in the same order. */
  basics: { title: string; text: string; meanings: string[] };
  letters: Record<LetterId, Letter>;
}

export const LETTERS: Partial<Record<Language, LetterTexts>> = { tr, en, ru, uk };

export const lettersPath = (language: Language, id?: LetterId) => {
  const texts = LETTERS[language];
  return texts && `${homePath(language)}/${id ? texts.letters[id].slug : texts.slug}`;
};

/** What an address shows: the list or one letter. Undefined for every other page. */
export const letterOfPath = (pathname: string): { language: Language; id?: LetterId } | undefined => {
  const path = pathname.replace(/(.)\/$/, "$1");
  for (const language of Object.keys(LETTERS) as Language[]) {
    for (const id of [undefined, ...LETTER_IDS]) if (lettersPath(language, id) === path) return { language, id };
  }
};

export const letterText = (id: LetterId) => BULGARIAN[id].lines.join("\n");
