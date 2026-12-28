import { isEgn, MONTHS } from "@/lib/document/checks";

/** A Bulgarian letter that somebody received, and what we say about it. Nothing is believed that does not stand in the letter. */

export type StepKind = "must" | "may" | "know";

export interface Step {
  kind: StepKind;
  text: string;
  /** The Bulgarian sentence it comes from. */
  quote: string;
  /** YYYY-MM-DD */
  date: string | null;
  daysFromReceipt: number | null;
  sure: boolean;
}

export interface Explanation {
  from: { text: string; quote: string } | null;
  about: string;
  steps: Step[];
  missing: string[];
  /** Signs of a fraud in the words of the message. */
  warnings: { text: string; quote: string }[];
  /** A draft of the answer, in the reader's language. */
  reply: string | null;
}

export interface Place {
  start: number;
  end: number;
}

export type CheckedStep = Step & { place: Place | null };
export type CheckedExplanation = Omit<Explanation, "steps"> & { steps: CheckedStep[]; /** Whether the numbers of the summary stand in the letter. */ aboutIsSure: boolean };

/** Personal numbers (ЕГН, ЛНЧ) stay in the browser. The length does not change, so every place in the text stays the same. */
export const hidePersonalNumbers = (text: string) =>
  text.replace(/(?<!\d)\d{10}(?!\d)/g, (number, at: number) =>
    isEgn(number) || /(ЕГН|ЛНЧ|ЛН\s|EGN|LNCH)[^\d\n]{0,25}$/i.test(text.slice(0, at)) ? "#".repeat(10) : number);

/** Finds a quote even when its spaces, line breaks or quotation marks came back a little different. */
export const findQuote = (text: string, quote: string): Place | null => {
  const simplify = (value: string) => {
    let simple = "";
    const places: number[] = [];
    for (let i = 0; i < value.length; i++) {
      const letter = /[\s\u00ad]/.test(value[i]) ? "" : /["'„“”«»‘’]/.test(value[i]) ? '"' : /[‐-―]/.test(value[i]) ? "-" : value[i].toLowerCase();
      if (!letter) continue;
      simple += letter[0];
      places.push(i);
    }
    return { simple, places };
  };
  const own = simplify(text);
  const wanted = simplify(quote).simple.replace(/^[".]+|[".]+$/g, "");
  const at = wanted.length < 3 ? -1 : own.simple.indexOf(wanted);
  if (at < 0) return null;
  const end = own.places[at + wanted.length - 1] + 1;
  return { start: own.places[at], end: end + (/^[.!?]/.test(text.slice(end)) ? 1 : 0) };
};

const joined = (text: string) => (text.match(/\d+(?:[ .,\u00a0]\d+)*/g) ?? []).map((number) => number.replace(/\D/g, ""));
const single = (text: string) => (text.match(/\d+/g) ?? []).map(Number);

/** Whether every number of the explanation also stands in the letter. Numbers below ten are often written as words. */
const numbersStandIn = (explained: string, letter: string) => {
  const known = new Set([...joined(letter), ...(letter.match(/\d+/g) ?? [])]);
  const parts = new Set(single(letter));
  return (explained.match(/\d+(?:[ .,\u00a0]\d+)*/g) ?? []).every((number) =>
    known.has(number.replace(/\D/g, "")) || single(number).every((part) => part < 10 || parts.has(part)));
};

const dateStandsIn = (date: string, quote: string) => {
  const [year, month, day] = date.split("-").map(Number);
  const numbers = single(quote);
  const years = numbers.filter((number) => number > 1900 && number < 2200);
  return numbers.includes(day) && (numbers.includes(month) || quote.toLowerCase().includes(MONTHS[month - 1] ?? "?"))
    && (!years.length || years.includes(year));
};

/** "в 14-дневен срок от получаването на това писмо": the days stand in the sentence, also when the explanation left them out. */
const daysIn = (quote: string) => {
  const [, a, b] = quote.match(/(?:(\d{1,3})\s*-?\s*дневен срок|(\d{1,3})\s+(?:календарни\s+)?дни),?\s+(?:считано\s+)?(?:от|след)\s+(?:датата на\s+)?(?:получаване|връчване)(?:то)?(?![а-я])(?!\s+на\s+(?!това|тази|този|настоящ|писмо|уведомлен|съобщен|покана))/i) ?? [];
  const days = Number(a ?? b);
  return days > 0 && days <= 365 ? days : null;
};

/** Compares the explanation with the letter. What cannot be found there is marked as unsure. */
export const checkExplanation = (letter: string, explanation: Explanation, isUnclear: (place: Place) => boolean = () => false): CheckedExplanation => ({
  ...explanation,
  // A false alarm is harmful too, so a warning needs its sentence in the letter.
  warnings: explanation.warnings.filter(({ quote }) => findQuote(letter, quote)),
  aboutIsSure: numbersStandIn(explanation.about, letter),
  steps: explanation.steps.map((step) => {
    const place = findQuote(letter, step.quote);
    const quote = place ? letter.slice(place.start, place.end) : "";
    const dateIsRight = !step.date || dateStandsIn(step.date, quote);
    const daysAreRight = !step.daysFromReceipt || step.daysFromReceipt < 10 || single(quote).includes(step.daysFromReceipt);
    return {
      ...step,
      place,
      // A wrong deadline is worse than none.
      date: dateIsRight ? step.date : null,
      daysFromReceipt: (daysAreRight ? step.daysFromReceipt : null) ?? (step.date ? null : daysIn(quote)),
      sure: step.sure && !!place && dateIsRight && daysAreRight && numbersStandIn(step.text, letter) && !isUnclear(place),
    };
  }),
});

const DAY = 86_400_000;
const toDay = (date: string) => Date.parse(`${date}T00:00:00Z`);
export const isoDate = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
export const addDays = (date: string, days: number) => new Date(toDay(date) + days * DAY).toISOString().slice(0, 10);
export const daysUntil = (date: string, today = isoDate(new Date())) => Math.round((toDay(date) - toDay(today)) / DAY);

/** The day of a step. A deadline that runs from the receipt needs the day on which the letter came. */
export const dayOf = ({ date, daysFromReceipt }: Pick<Step, "date" | "daysFromReceipt">, received: string) =>
  date ?? (daysFromReceipt && received ? addDays(received, daysFromReceipt) : null);

const calendarText = (text: string) => text.replace(/([\\;,])/g, "\\$1").replace(/\n/g, "\\n");
/** A line of a calendar file holds at most 75 bytes. */
const fold = (line: string) => {
  const encoder = new TextEncoder();
  let out = "";
  let size = 0;
  for (const letter of line) {
    const bytes = encoder.encode(letter).length;
    if (size + bytes > 73) { out += "\r\n "; size = 1; }
    out += letter;
    size += bytes;
  }
  return out;
};

/** A whole day in the calendar of the phone or the computer, with a reminder two days before. */
export const calendarFile = (day: string, title: string, note: string) => [
  "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//GrammaBG//Letter//EN", "BEGIN:VEVENT",
  `UID:${crypto.randomUUID()}@grammabg.com`,
  `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, "")}`,
  `DTSTART;VALUE=DATE:${day.replace(/-/g, "")}`,
  `DTEND;VALUE=DATE:${addDays(day, 1).replace(/-/g, "")}`,
  `SUMMARY:${calendarText(title)}`, `DESCRIPTION:${calendarText(note)}`,
  "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-P2D", `DESCRIPTION:${calendarText(title)}`, "END:VALARM",
  "END:VEVENT", "END:VCALENDAR", "",
].map(fold).join("\r\n");

/** Opens the new event in Google Calendar, filled in. The visitor saves it there, so no access to the account is needed. */
export const googleCalendarLink = (day: string, title: string, note: string) =>
  `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: "TEMPLATE", text: title, details: note, dates: `${day}/${addDays(day, 1)}`.replace(/-/g, ""),
  })}`;

/** A made-up letter for the example. Its dates are always a few days ahead. */
export const exampleLetter = () => {
  const workday = (days: number) => {
    const date = new Date(Date.now() + days * DAY);
    while (date.getDay() % 6 === 0) date.setTime(date.getTime() + DAY);
    return isoDate(date);
  };
  const [visit, due] = [workday(6), workday(12)];
  const written = (date: string) => `${date.split("-").reverse().join(".")} г.`;
  const quotes = [
    "Моля да заплатите сумата по банков път или на нашата каса в срок до " + written(due),
    `На ${written(visit)} между 9:00 и 12:00 часа наш служител ще провери водомера. Моля да осигурите достъп до жилището.`,
    "При неплащане в срок водоподаването ще бъде прекъснато.",
    "Можете да възразите писмено в 14-дневен срок от получаването на това писмо.",
  ];
  return {
    text: [
      "„ВиК Пример“ ООД", "Изх. № 1482", "",
      "До г-жа Анна Петрова", "ул. „Роза“ № 5, ап. 12", "",
      "УВЕДОМЛЕНИЕ", "",
      "Уважаема госпожо Петрова,", "",
      "Уведомяваме Ви, че за партида № 30417 имате неплатени сметки за вода в размер на 86,40 евро.",
      ...quotes, "",
      "С уважение,", "Отдел „Клиенти“",
    ].join("\n"),
    steps: [
      { kind: "must", quote: quotes[0], date: due, daysFromReceipt: null, sure: true },
      { kind: "must", quote: quotes[1], date: visit, daysFromReceipt: null, sure: true },
      { kind: "know", quote: quotes[2], date: null, daysFromReceipt: null, sure: true },
      { kind: "may", quote: quotes[3], date: null, daysFromReceipt: 14, sure: true },
    ] as Omit<Step, "text">[],
  };
};
