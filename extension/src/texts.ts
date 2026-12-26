/// <reference types="chrome" />
import { translations } from "@/i18n/translations";

/** Bulgarian, unless the browser speaks another language. */
export const language = chrome.i18n.getUILanguage().startsWith("bg") ? "bg" : "en";
export const t = translations[language];
