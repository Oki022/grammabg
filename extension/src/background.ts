/// <reference types="chrome" />
import { correct } from "./api";

const MENU = "correct";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: MENU, title: chrome.i18n.getMessage("menu"), contexts: ["selection", "editable"] });
});

/** Opens the panel in the page. The page can be read only now, after the user asked for it. */
const openPanel = async (tabId: number, frameId?: number, selected?: string) => {
  try {
    await chrome.scripting.executeScript({
      target: frameId === undefined ? { tabId, allFrames: true } : { tabId, frameIds: [frameId] },
      files: ["panel.js"],
    });
  } catch {
    // Chrome does not let extensions into its own pages, so the text is corrected in the small window.
    await chrome.storage.session.set({ waiting: selected ?? "" });
    await chrome.action.openPopup?.().catch(() => undefined);
  }
};

chrome.contextMenus.onClicked.addListener(({ menuItemId, frameId, selectionText }, tab) => {
  if (menuItemId === MENU && tab?.id !== undefined) openPanel(tab.id, frameId ?? 0, selectionText);
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === "correct" && tab?.id !== undefined) openPanel(tab.id);
});

chrome.runtime.onMessage.addListener((message, sender, answer) => {
  if (sender.id !== chrome.runtime.id || message?.type !== "correct" || typeof message.text !== "string") return;
  correct(message.text).then(answer);
  return true;
});
