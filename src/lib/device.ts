/** What this browser remembers about a person. The language, the colors and the cookie choice are not personal. */
const PERSONAL_KEYS = ["grammabg-history", "grammabg-kept-words", "grammabg-learned", "grammabg-phone"];

/** The phone number for the end of a letter. */
export const PHONE_KEY = "grammabg-phone";

export const clearDevice = () => {
  PERSONAL_KEYS.forEach((key) => localStorage.removeItem(key));
  // The letter that was being written.
  sessionStorage.clear();
};
