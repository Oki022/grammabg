/** The languages of the site, in the order of the menu: Bulgarian, then those of the people who live and work in Bulgaria.
 *  "short" stands on the button of the menu. */
export const LANGUAGES = {
  bg: { name: "Български", short: "BG", locale: "bg-BG", dir: "ltr" },
  en: { name: "English", short: "EN", locale: "en-IE", dir: "ltr" },
  tr: { name: "Türkçe", short: "TR", locale: "tr-TR", dir: "ltr" },
  ru: { name: "Русский", short: "RU", locale: "ru-RU", dir: "ltr" },
  uk: { name: "Українська", short: "UA", locale: "uk-UA", dir: "ltr" },
  de: { name: "Deutsch", short: "DE", locale: "de-DE", dir: "ltr" },
  // The digits stay the ones that stand in Bulgarian documents.
  ar: { name: "العربية", short: "عربي", locale: "ar-u-nu-latn", dir: "rtl" },
  zh: { name: "中文", short: "中文", locale: "zh-CN", dir: "ltr" },
} as const;

export type Language = keyof typeof LANGUAGES;

export const LANGUAGE_CODES = Object.keys(LANGUAGES) as Language[];

export const isLanguage = (code: string | null | undefined): code is Language => LANGUAGE_CODES.some((known) => known === code);

/** The home page has its own address in every language, so that search engines can show the right one. */
export const homePath = (language: Language) => (language === "bg" ? "/" : `/${language}`);

/** The language of a home page address. Undefined for every other page. */
export const languageOfHome = (pathname: string): Language | undefined => {
  const path = pathname.replace(/(.)\/$/, "$1");
  return LANGUAGE_CODES.find((code) => homePath(code) === path);
};

const shareOf = (text: string, letters: RegExp) => (text.match(letters)?.length ?? 0) / (text.match(/\p{L}/gu)?.length || 1);

/** The language in which the reader can check a Bulgarian text. On the Bulgarian page it is read from the letters
 *  they wrote with, and left open when those could belong to several languages. */
export const readerLanguage = (text: string, site: Language): Language | undefined => {
  if (site !== "bg") return site;
  if (shareOf(text, /\p{Script=Han}/gu) > 0.5) return "zh";
  if (shareOf(text, /\p{Script=Arabic}/gu) > 0.5) return "ar";
  if (shareOf(text, /[іїєґ]/gi) > 0.02) return "uk";
  if (shareOf(text, /[ыэё]/gi) > 0.01) return "ru";
};

/** A text that depends on a number. Bulgarian has two forms, Russian three, Arabic six. */
export type Plural = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

export const plural = (forms: Plural, n: number, language: Language) =>
  (forms[new Intl.PluralRules(LANGUAGES[language].locale).select(n)] ?? forms.other).replace("{n}", String(n));
