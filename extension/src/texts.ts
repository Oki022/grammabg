/// <reference types="chrome" />
import { isLanguage, LANGUAGES, plural, type Plural } from "@/i18n/languages";
import { ar } from "@/i18n/texts/ar";
import { bg } from "@/i18n/texts/bg";
import { de } from "@/i18n/texts/de";
import { en } from "@/i18n/texts/en";
import { ru } from "@/i18n/texts/ru";
import { tr } from "@/i18n/texts/tr";
import { uk } from "@/i18n/texts/uk";
import { zh } from "@/i18n/texts/zh";

const browserLanguage = chrome.i18n.getUILanguage().slice(0, 2);

/** The language of the browser, or English when we do not have it. */
export const language = isLanguage(browserLanguage) ? browserLanguage : "en";
export const { dir } = LANGUAGES[language];
export const t = { ar, bg, de, en, ru, tr, uk, zh }[language];
export const count = (forms: Plural, n: number) => plural(forms, n, language);
