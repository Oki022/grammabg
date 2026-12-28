/**
 * Finds mistakes that are not spelling: a wrong IBAN, a date that does not exist, a sum that does not add up.
 *
 * Everything here is arithmetic with fixed rules, done in the browser. No language model takes part,
 * so a finding is never a guess. When a rule cannot be applied with certainty, nothing is reported.
 */

export interface TableCell {
  text: string;
  /** The paragraph the cell starts with. */
  block: number;
}

export type FindingKind = "iban" | "ibanLength" | "eik" | "eikLength" | "egn" | "date" | "weekday" | "euro" | "words" | "sum" | "vat" | "product";

export interface Finding {
  kind: FindingKind;
  block: number;
  start: number;
  end: number;
  /** What stands in the document. */
  text: string;
  /** What it should be, where that can be calculated. */
  expected?: string;
}

export interface CheckReport {
  findings: Finding[];
  /** How many things were checked, so that a clean document also gets an answer. */
  checked: { ibans: number; ids: number; dates: number; amounts: number };
}

/** The fixed rate at which the lev was replaced by the euro. */
const LEV_PER_EURO = 1.95583;

const IBAN_LENGTH: Record<string, number> = {
  AT: 20, BE: 16, BG: 22, CH: 21, CY: 28, CZ: 24, DE: 22, DK: 18, ES: 24, FR: 27, GB: 22, GR: 27, HR: 21, HU: 28,
  IE: 22, IT: 27, LU: 20, MK: 19, NL: 18, PL: 28, PT: 25, RO: 24, RS: 22, SE: 24, SI: 19, SK: 24, TR: 26,
};

const isIban = (iban: string) => {
  const moved = iban.slice(4) + iban.slice(0, 4);
  let rest = 0;
  for (const char of moved) {
    const value = parseInt(char, 36);
    rest = (rest * (value > 9 ? 100 : 10) + value) % 97;
  }
  return rest === 1;
};

const weighted = (digits: number[], weights: number[]) => weights.reduce((sum, w, i) => sum + w * digits[i], 0) % 11;

const isEik = (text: string) => {
  const d = Array.from(text, Number);
  let control = weighted(d, [1, 2, 3, 4, 5, 6, 7, 8]);
  if (control === 10) control = weighted(d, [3, 4, 5, 6, 7, 8, 9, 10]) % 10;
  if (control !== d[8]) return false;
  if (d.length === 9) return true;
  const branch = d.slice(8, 12);
  control = weighted(branch, [2, 7, 3, 5]);
  if (control === 10) control = weighted(branch, [4, 9, 5, 7]) % 10;
  return control === d[12];
};

export const isEgn = (text: string) => {
  const d = Array.from(text, Number);
  let year = 1900 + d[0] * 10 + d[1];
  let month = d[2] * 10 + d[3];
  if (month > 40) { month -= 40; year += 100; } else if (month > 20) { month -= 20; year -= 100; }
  return dateExists(d[4] * 10 + d[5], month, year) && (weighted(d, [2, 4, 8, 5, 10, 9, 7, 3, 6]) % 10) === d[9];
};

const dateExists = (day: number, month: number, year: number) =>
  month >= 1 && month <= 12 && day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate();

export const MONTHS = ["януари", "февруари", "март", "април", "май", "юни", "юли", "август", "септември", "октомври", "ноември", "декември"];
export const WEEKDAYS = ["неделя", "понеделник", "вторник", "сряда", "четвъртък", "петък", "събота"];
const DATE = `(\\d{1,2})(?:\\.(\\d{1,2})\\.|\\s(${MONTHS.join("|")})\\s)(\\d{4})`;
const LETTER = "а-яА-Яa-zA-Z";

/** "1 234,50", "1.234,50" and "1234.50" are the same number. */
export const parseAmount = (text: string): number | null => {
  const clean = text.replace(/[\s\u00a0\u202f]/g, "");
  if (!/^\d[\d.,]*$/.test(clean)) return null;
  const decimal = clean.match(/[.,](\d{1,2})$/);
  const whole = decimal ? clean.slice(0, -decimal[0].length) : clean;
  if (/[.,]/.test(whole) && !/^\d{1,3}([.,]\d{3})+$/.test(whole)) return null;
  return Number(whole.replace(/[.,]/g, "") + (decimal ? `.${decimal[1]}` : ""));
};

export const formatAmount = (value: number) => {
  const [whole, cents] = value.toFixed(2).split(".");
  return `${whole.replace(/\B(?=(\d{3})+$)/g, " ")},${cents}`;
};

const NUMBER_WORDS: Record<string, number> = {
  нула: 0, един: 1, една: 1, едно: 1, два: 2, две: 2, три: 3, четири: 4, пет: 5, шест: 6, седем: 7, осем: 8, девет: 9, десет: 10,
  единадесет: 11, единайсет: 11, дванадесет: 12, дванайсет: 12, тринадесет: 13, тринайсет: 13, четиринадесет: 14, четиринайсет: 14,
  петнадесет: 15, петнайсет: 15, шестнадесет: 16, шестнайсет: 16, седемнадесет: 17, седемнайсет: 17, осемнадесет: 18, осемнайсет: 18,
  деветнадесет: 19, деветнайсет: 19, двадесет: 20, двайсет: 20, тридесет: 30, трийсет: 30, четиридесет: 40, четирийсет: 40,
  петдесет: 50, шестдесет: 60, шейсет: 60, седемдесет: 70, осемдесет: 80, деветдесет: 90, сто: 100, двеста: 200, триста: 300,
  четиристотин: 400, петстотин: 500, шестстотин: 600, седемстотин: 700, осемстотин: 800, деветстотин: 900,
};

/** "шестстотин деветдесет и пет" is 695. An unknown word gives null. */
export const parseNumberWords = (text: string): number | null => {
  let total = 0;
  let group = 0;
  let found = false;
  for (const word of text.toLowerCase().split(/[\s-]+/).filter(Boolean)) {
    if (word === "и") continue;
    if (word === "хиляда" || word === "хиляди") { total += (group || 1) * 1000; group = 0; }
    else if (/^милиона?$/.test(word)) { total += (group || 1) * 1_000_000; group = 0; }
    else if (word in NUMBER_WORDS) group += NUMBER_WORDS[word];
    else return null;
    found = true;
  }
  return found ? total + group : null;
};

const AMOUNT = "\\d{1,3}(?:[ \\u00a0.]\\d{3})+(?:,\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?";
const LEV = "лв\\.?|лева|BGN";
const EURO = "€|евро|EUR";

export const checkDocument = (blocks: string[], tables: TableCell[][][] = []): CheckReport => {
  const findings: Finding[] = [];
  const checked = { ibans: 0, ids: 0, dates: 0, amounts: 0 };

  blocks.forEach((text, block) => {
    const add = (kind: FindingKind, start: number, length: number, expected?: string) =>
      findings.push({ kind, block, start, end: start + length, text: text.slice(start, start + length), expected });

    for (const match of text.matchAll(/(?<![A-Za-z0-9])([A-Z]{2})\d{2}(?=[ \u00a0]?[A-Z0-9])/g)) {
      const length = IBAN_LENGTH[match[1]];
      if (!length) continue;
      const tail = text.slice(match.index).match(/^(?:[A-Z0-9][ \u00a0]?)+/)![0];
      let iban = "";
      let used = 0;
      while (used < tail.length && iban.length < length) {
        if (/[A-Z0-9]/.test(tail[used])) iban += tail[used];
        used++;
      }
      if (iban.length < 12) continue;
      checked.ibans++;
      const sticks = /[A-Za-z0-9]/.test(text[match.index + used] ?? "");
      if (iban.length < length || sticks) add("ibanLength", match.index, tail.trimEnd().length, String(length));
      else if (!isIban(iban)) add("iban", match.index, used);
    }

    for (const match of text.matchAll(/(?:ЕИК|БУЛСТАТ|Булстат)[^\d\n]{0,14}?(\d{7,14})(?!\d)/g)) {
      const start = match.index + match[0].length - match[1].length;
      const { length } = match[1];
      // A person can be registered with their ten-digit personal number.
      if (length === 10) continue;
      checked.ids++;
      if (length !== 9 && length !== 13) add("eikLength", start, length);
      else if (!isEik(match[1])) add("eik", start, length);
    }

    for (const match of text.matchAll(/ЕГН[^\d\n]{0,6}?(\d{10})(?!\d)/g)) {
      checked.ids++;
      if (!isEgn(match[1])) add("egn", match.index + match[0].length - 10, 10);
    }

    const readDate = (day: string, month: string | undefined, name: string | undefined, year: string) =>
      [Number(day), month ? Number(month) : MONTHS.indexOf(name!.toLowerCase()) + 1, Number(year)] as const;
    for (const match of text.matchAll(new RegExp(`(?<![\\d.])${DATE}(?!\\d)`, "gi"))) {
      const [day, month, year] = readDate(match[1], match[2], match[3], match[4]);
      if (year < 1800 || year > 2200) continue;
      checked.dates++;
      if (!dateExists(day, month, year)) { add("date", match.index, match[0].length); continue; }
      const real = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
      const before = text.slice(0, match.index).match(new RegExp(`(?<![${LETTER}])(${WEEKDAYS.join("|")})[,\\s(]{1,3}$`, "i"));
      const after = text.slice(match.index + match[0].length).match(new RegExp(`^(\\s?г\\.?)?[,\\s(]{1,3}(${WEEKDAYS.join("|")})(?![${LETTER}])`, "i"));
      const written = before?.[1] ?? after?.[2];
      if (written && written.toLowerCase() !== real) {
        if (before) add("weekday", match.index - before[0].length, before[0].length + match[0].length, real);
        else add("weekday", match.index, match[0].length + after![0].length, real);
      }
    }

    const pair = (first: string, second: string) =>
      new RegExp(`(?<![\\d.,])(${AMOUNT})\\s?(?:${first})\\s?[(/=≈–-]{1,2}\\s?(${AMOUNT})\\s?(?:${second})`, "gi");
    for (const [first, second, toSecond] of [[LEV, EURO, 1 / LEV_PER_EURO], [EURO, LEV, LEV_PER_EURO]] as const) {
      for (const match of text.matchAll(pair(first, second))) {
        const [a, b] = [parseAmount(match[1]), parseAmount(match[2])];
        if (a === null || b === null) continue;
        checked.amounts++;
        const tolerance = /[.,]\d{1,2}$/.test(match[2]) ? 0.02 : 1;
        if (Math.abs(a * toSecond - b) > tolerance) add("euro", match.index, match[0].length, `${formatAmount(a * toSecond)} ${second === EURO ? "€" : "лв."}`);
      }
    }

    for (const match of text.matchAll(new RegExp(`(?<![\\d.,])(${AMOUNT})\\s?(?:${LEV}|${EURO})\\s?[,(/–-]{0,2}\\s?(?:словом:?\\s*)?([а-я][а-я\\s-]+?)\\s(?:лева|евро)`, "gi"))) {
      const [amount, words] = [parseAmount(match[1]), parseNumberWords(match[2])];
      if (amount === null || words === null) continue;
      checked.amounts++;
      if (Math.trunc(amount) !== words) add("words", match.index, match[0].length);
    }
  });

  for (const table of tables) checkTable(table, findings, checked);
  return { findings, checked };
};

const cellAmount = (text: string) => parseAmount(text.replace(new RegExp(`\\s?(?:${LEV}|${EURO})\\s?$`, "i"), "").replace(/^€\s?/, ""));
const near = (a: number, b: number) => Math.abs(a - b) < 0.015;

const checkTable = (table: TableCell[][], findings: Finding[], checked: CheckReport["checked"]) => {
  if (table.length < 3) return;
  const add = (kind: FindingKind, cell: TableCell, expected: number) =>
    findings.push({ kind, block: cell.block, start: 0, end: cell.text.length, text: cell.text, expected: formatAmount(expected) });

  // Quantity x price = amount, when the headings say so.
  const heads = table[0].map((cell) => cell.text.toLowerCase());
  const quantity = heads.findIndex((h) => /^(кол|брой|бр\.)/.test(h));
  const price = heads.findIndex((h) => /цена/.test(h));
  const amount = heads.findIndex((h, i) => i > Math.max(quantity, price) && /(сума|стойност|общо|всичко)/.test(h));
  if (quantity >= 0 && price >= 0 && amount >= 0) {
    for (const row of table.slice(1)) {
      if (row.length !== heads.length) continue;
      const [q, p, a] = [quantity, price, amount].map((i) => cellAmount(row[i].text));
      if (q === null || p === null || a === null) continue;
      checked.amounts++;
      if (!near(q * p, a)) add("product", row[amount], q * p);
    }
  }

  // The last column against its total. Discounts and advance payments follow no fixed rule, so such tables are skipped.
  if (table.some((row) => /отстъпк|аванс|остатък|доплащ|платен/i.test(row[0]?.text ?? ""))) return;
  let sum = 0;
  let rows = 0;
  let total: number | null = null;
  let vat = 0;
  for (const [index, row] of table.entries()) {
    if (row.length < 2) return;
    const label = row.map((cell) => cell.text).find((text) => /\p{L}/u.test(text)) ?? "";
    const last = row[row.length - 1];
    const value = cellAmount(last.text);
    if (value === null) {
      if (index === 0) continue;
      return;
    }
    const isTotal = /^(общо|всичко|сума|крайна сума|за плащане|междинна сума|данъчна основа)/i.test(label);
    if (/^ддс/i.test(label) && total !== null) {
      vat = value;
      if (!/20\s?%/.test(label)) continue;
      checked.amounts++;
      if (!near(total * 0.2, value)) add("vat", last, Math.round(total * 20) / 100);
    } else if (isTotal) {
      if (rows < 2) return;
      const expected = total === null ? sum : total + vat;
      checked.amounts++;
      if (!near(expected, value)) add("sum", last, expected);
      total = value;
      vat = 0;
    } else {
      if (total !== null) return;
      sum += value;
      rows++;
    }
  }
};
