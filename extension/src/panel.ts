/// <reference types="chrome" />
import { REQUEST_CHARS } from "@/lib/plans";
import type { Answer } from "./api";
import { make } from "./dom";
import { findTarget, type Target } from "./fields";
import { button, showBusy, showFailure, showNote, showResult } from "./result";
import { STYLE } from "./style";
import { dir, language, t } from "./texts";

/** The panel beside the text. This file is put into a page only when the user asks for a correction. */

const ID = "grammabg-panel";

const openPanel = (target: Target | null) => {
  document.getElementById(ID)?.remove();
  const host = make("div", { id: ID });
  // The page cannot reach into the panel and its styles stay outside.
  const shadow = host.attachShadow({ mode: "closed" });
  const body = make("main");
  const before = document.activeElement;
  const close = () => {
    host.remove();
    document.removeEventListener("keydown", onKey, true);
    if (before instanceof HTMLElement) before.focus({ preventScroll: true });
  };
  const onKey = (event: KeyboardEvent) => {
    // Tab goes from the field into the panel, Escape goes back.
    const isTab = event.key === "Tab" && !event.shiftKey && document.activeElement !== host;
    if (event.key !== "Escape" && !isTab) return;
    event.preventDefault();
    event.stopPropagation();
    if (isTab) (body.querySelector<HTMLElement>(".main") ?? panel).focus();
    else close();
  };
  const panel = make("div", { className: "box panel", role: "dialog", label: "GrammaBG", tabIndex: -1, lang: language, dir },
    make("header", {}, make("b", {}, "Gramma", make("i", {}, "BG")), button(t.common.close, close, "ghost")), body);
  shadow.append(make("style", {}, STYLE), panel);

  // The field keeps the cursor while the panel is used, and the page does not hear the keys.
  panel.addEventListener("mousedown", (event) => event.preventDefault());
  for (const name of ["keydown", "keyup", "keypress"]) host.addEventListener(name, (event) => event.stopPropagation());
  document.addEventListener("keydown", onKey, true);

  Object.assign(host.style, { all: "initial", position: "fixed", margin: "0", padding: "0", border: "0", background: "none", overflow: "visible", zIndex: "2147483647", inset: "auto" });
  // Everything outside an open dialog is dead, so the panel goes into it.
  (before?.closest("dialog:modal") ?? document.documentElement).append(host);
  // Above the windows of the page, where the browser can do that.
  if ("showPopover" in host) {
    host.popover = "manual";
    host.showPopover();
  }

  const place = () => {
    const { width, height } = panel.getBoundingClientRect();
    // Under the text, over it, or beside it: the user should see both.
    let [left, top] = [innerWidth - width - 16, 16];
    if (target) {
      const { rect } = target;
      if (rect.bottom + height + 16 <= innerHeight) [left, top] = [rect.left, rect.bottom + 8];
      else if (rect.top - height - 16 >= 0) [left, top] = [rect.left, rect.top - height - 8];
      else [left, top] = [rect.right + 12, rect.top];
    }
    const clamp = (value: number, max: number) => Math.max(8, Math.min(value, max));
    host.style.left = `${clamp(left, innerWidth - width - 8)}px`;
    host.style.top = `${clamp(top, innerHeight - height - 8)}px`;
  };
  new ResizeObserver(place).observe(panel);

  const run = async () => {
    if (!target?.text) return showNote(body, t.extension.nothing);
    if (target.text.length > REQUEST_CHARS) return showNote(body, t.extension.tooLong);
    showBusy(body);
    const answer: Answer = await chrome.runtime.sendMessage({ type: "correct", text: target.text }).catch(() => ({ failure: "generic" }));
    if ("failure" in answer) showFailure(body, answer.failure, answer.reason, run);
    else showResult(body, { original: target.text, corrected: answer.text, remaining: answer.remaining, replace: target.replace, onReplaced: () => setTimeout(close, 1500) });
  };
  run();
  place();
};

// With the keyboard shortcut every frame of the page gets this file. Only the one with the cursor answers.
const active = document.activeElement;
if (document.hasFocus() && !(active instanceof HTMLIFrameElement)) openPanel(findTarget());
