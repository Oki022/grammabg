import { LANGUAGES, type Language } from "@/i18n/languages";

/** Prices and limits in one place. The same numbers stand in the server functions, which decide. */
export const PRICES = {
  monthly: { amount: 2.99 },
  yearly: { amount: 19.99 },
} as const;

/** One page is 1800 characters, the way publishers and translators count it. */
export const PAGE_CHARS = 1800;

export const FREE_CHECKS_PER_DAY = 10;
export const FREE_PAGES = 10;
export const PRO_PAGES = 100;
export const PRO_PAGES_PER_MONTH = 1000;
export const PRO_FILES_AT_ONCE = 20;

/** The server takes this much text in one request. A longer document is sent in parts. */
export const REQUEST_CHARS = FREE_PAGES * PAGE_CHARS;

export const formatPrice = (amount: number, language: Language) =>
  new Intl.NumberFormat(LANGUAGES[language].locale, {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
