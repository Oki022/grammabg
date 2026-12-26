import { type Language, LANGUAGES } from "@/i18n/languages";
import type { Texts } from "@/i18n/texts/bg";
import { type Finding, WEEKDAYS } from "@/lib/document/checks";

/** The right weekday as it has to stand in the document, with its name in the reader's language before it. */
const weekday = (bulgarian: string, language: Language) => {
  // The first of January 2023 was a Sunday, the first day of the list.
  const day = Date.UTC(2023, 0, 1 + WEEKDAYS.indexOf(bulgarian));
  const name = new Intl.DateTimeFormat(LANGUAGES[language].locale, { weekday: "long", timeZone: "UTC" }).format(day);
  return name === bulgarian ? bulgarian : `${name} (${bulgarian})`;
};

/** What to look at, with the calculated value in it. */
export const hintOf = ({ kind, expected = "" }: Finding, t: Texts, language: Language) =>
  t.findings.kinds[kind].hint.replace("{expected}", kind === "weekday" ? weekday(expected, language) : expected);
