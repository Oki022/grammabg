/** The text in the editor. It stays while the tab is open. */
const DRAFT_KEY = "grammabg-draft";

export const readDraft = () => sessionStorage.getItem(DRAFT_KEY) ?? "";
export const saveDraft = (text: string) => sessionStorage.setItem(DRAFT_KEY, text);
