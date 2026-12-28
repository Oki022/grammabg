/** Names and terms the user never wants changed. They are remembered in this browser. */
const STORAGE_KEY = "grammabg-kept-words";

const normalize = (word: string) => word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

export const readKeptWords = (): ReadonlySet<string> => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return new Set(Array.isArray(saved) ? saved.filter((word) => typeof word === "string") : []);
  } catch {
    return new Set();
  }
};

export const isKept = (words: ReadonlySet<string>, original: string) => words.has(normalize(original));

export const keepWord = (word: string): ReadonlySet<string> => {
  const words = new Set(readKeptWords()).add(normalize(word));
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...words]));
  return words;
};

export const releaseWord = (word: string): ReadonlySet<string> => {
  const words = new Set(readKeptWords());
  words.delete(word);
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...words]));
  return words;
};
