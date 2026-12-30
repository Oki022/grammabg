/**
 * Letters that are ready before anybody writes. Only the places in curly brackets are filled in, so they need no
 * corrector and cost no check. The sentences are the same in every language of the site; their translations stand in
 * `letterFrame.situations` of the texts, one for each line and the closing.
 */
export type SituationId = "rent" | "document" | "bill" | "job";
export const SITUATION_IDS: SituationId[] = ["rent", "document", "bill", "job"];

export type FieldId = "leaveDay" | "deposit" | "city" | "document" | "company" | "billDay" | "amount" | "number" | "employer" | "lastDay";
/** The address belongs to the person, not to one letter. */
export type GapId = FieldId | "address";
export type Values = Partial<Record<GapId, string>>;

interface Situation { to?: string; greeting: string; lines: string[]; closing: string; fields: FieldId[] }

export const SITUATIONS: Record<SituationId, Situation> = {
  rent: {
    greeting: "Здравейте,",
    lines: [
      "Пиша Ви за жилището на адрес: {address}.",
      "Желая да прекратя договора за наем, считано от {leaveDay}.",
      "Моля да ми върнете депозита в размер на {deposit} евро.",
      "Кога Ви е удобно да предам ключовете?",
    ],
    closing: "Моля да ми отговорите писмено.",
    fields: ["leaveDay", "deposit"],
  },
  document: {
    to: "До община {city}",
    greeting: "Уважаеми госпожи и господа,",
    lines: ["Живея на адрес: {address}.", "Моля да ми издадете {document}.", "Кога мога да го получа?"],
    closing: "Моля да ми отговорите писмено.",
    fields: ["city", "document"],
  },
  bill: {
    to: "До {company}",
    greeting: "Уважаеми госпожи и господа,",
    lines: [
      "Оспорвам сметката си от {billDay} на стойност {amount} евро. Клиентският ми номер е {number}.",
      "Сумата е по-висока от обичайната и смятам, че има грешка.",
      "Моля да проверите сметката и да ми обясните как е изчислена сумата.",
    ],
    closing: "Моля да ми отговорите писмено.",
    fields: ["company", "billDay", "amount", "number"],
  },
  job: {
    to: "До {employer}",
    greeting: "Уважаеми госпожи и господа,",
    lines: [
      "Уведомявам Ви, че прекратявам трудовия си договор с предизвестие.",
      "Последният ми работен ден ще бъде {lastDay}.",
      "Моля да подготвите документите ми и да ми изплатите дължимите суми.",
    ],
    closing: "Благодаря Ви за съвместната работа.",
    fields: ["employer", "lastDay"],
  },
};

/** What an office can be asked for. The names have to be right, so they are chosen and not written. */
export const DOCUMENTS = {
  address: "удостоверение за настоящ адрес",
  permanent: "удостоверение за постоянен адрес",
  family: "удостоверение за семейно положение",
  birth: "дубликат на удостоверение за раждане",
};
export type DocumentId = keyof typeof DOCUMENTS;

export const DAY_FIELDS: GapId[] = ["leaveDay", "billDay", "lastDay"];

const numbers = (date: Date) => `${String(date.getDate()).padStart(2, "0")}.${String(date.getMonth() + 1).padStart(2, "0")}.${date.getFullYear()}`;
export const bulgarianDay = (date: Date) => `${numbers(date)} г.`;

/** What stands in the gap. `documents` are the names in the language of the text. */
const written = (gap: GapId, values: Values, documents: Record<DocumentId, string>) => {
  const value = values[gap]?.trim() ?? "";
  if (!value) return "";
  if (gap === "document") return documents[value as DocumentId];
  if (!DAY_FIELDS.includes(gap)) return value;
  const day = new Date(`${value}T12:00:00`);
  return documents === DOCUMENTS ? bulgarianDay(day) : numbers(day);
};

export interface Piece { gap?: GapId; text: string }

/** A line in pieces: plain words and gaps. An empty gap has no text. */
export const piecesOf = (line: string, values: Values, documents: Record<DocumentId, string> = DOCUMENTS): Piece[] => {
  const pieces: Piece[] = line.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? { gap: part as GapId, text: written(part as GapId, values, documents) } : { text: part }));
  // "31.01.2027 г." brings its own full stop.
  return pieces.map((piece, i) => (!piece.gap && pieces[i - 1]?.text.endsWith(".") && piece.text.startsWith(".") ? { text: piece.text.slice(1) } : piece));
};

/** An empty gap becomes dots, to be filled in by hand. */
export const fill = (line: string, values: Values, documents?: Record<DocumentId, string>) =>
  piecesOf(line, values, documents).map((piece) => (piece.gap && !piece.text ? "............" : piece.text)).join("");
