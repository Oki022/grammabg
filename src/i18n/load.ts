import { isLanguage, type Language } from "./languages";
import { bg, type Texts } from "./texts/bg";

const STORAGE_KEY = "gramma_lang";

/** Every language is a file of its own, so that nobody downloads the others. */
const LOADERS: Record<Exclude<Language, "bg">, () => Promise<Texts>> = {
  en: () => import("./texts/en").then((file) => file.en),
  tr: () => import("./texts/tr").then((file) => file.tr),
  ru: () => import("./texts/ru").then((file) => file.ru),
  uk: () => import("./texts/uk").then((file) => file.uk),
  de: () => import("./texts/de").then((file) => file.de),
  ar: () => import("./texts/ar").then((file) => file.ar),
  zh: () => import("./texts/zh").then((file) => file.zh),
};

export interface LoadedLanguage {
  language: Language;
  t: Texts;
}

export const loadLanguage = async (language: Language): Promise<LoadedLanguage> =>
  ({ language, t: language === "bg" ? bg : await LOADERS[language]() });

export const saveLanguage = (language: Language) => localStorage.setItem(STORAGE_KEY, language);

/**
 * The language of the browser. English says nothing about the visitor, because many Bulgarians and the search
 * engines have it, so the site stays Bulgarian then. The menu is always in the header.
 */
const languageOfBrowser = (): Language => {
  const wished = navigator.languages.map((code) => code.slice(0, 2).toLowerCase());
  if (wished.includes("bg") || wished[0] === "en") return "bg";
  return wished.find(isLanguage) ?? "en";
};

/** The address decides first, then the last choice, then the browser. */
export const loadFirstLanguage = async (): Promise<LoadedLanguage> => {
  // "/tr" is the home page, "/tr/…" a letter in the same language.
  const [, first] = window.location.pathname.split("/");
  const ofAddress = isLanguage(first) ? first : undefined;
  const saved = localStorage.getItem(STORAGE_KEY);
  const language = ofAddress && ofAddress !== "bg" ? ofAddress : isLanguage(saved) ? saved : languageOfBrowser();
  // Without the file of a language the site still opens.
  return loadLanguage(language).catch(() => loadLanguage("bg"));
};
