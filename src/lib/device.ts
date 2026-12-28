/** What this browser remembers about a person. The language, the colors and the cookie choice are not personal. */
const PERSONAL_KEYS = ["grammabg-history", "grammabg-kept-words", "grammabg-learned"];

export const clearDevice = () => PERSONAL_KEYS.forEach((key) => localStorage.removeItem(key));
