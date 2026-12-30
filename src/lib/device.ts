/** What this browser remembers about a person. The language, the colors and the cookie choice are not personal. */
const PERSONAL_KEYS = ["grammabg-history", "grammabg-kept-words", "grammabg-learned", "grammabg-phone", "grammabg-name", "grammabg-address"];

/** What stands in every own letter. */
export const PHONE_KEY = "grammabg-phone";
export const NAME_KEY = "grammabg-name";
export const ADDRESS_KEY = "grammabg-address";

export const clearDevice = () => PERSONAL_KEYS.forEach((key) => localStorage.removeItem(key));
