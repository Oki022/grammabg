/// <reference types="chrome" />
import { REQUEST_CHARS } from "@/lib/plans";
import { correct, readEmail, signIn, signOut } from "./api";
import { make } from "./dom";
import { button, showBusy, showFailure, showNote, showResult } from "./result";
import { STYLE } from "./style";
import { dir, language, t } from "./texts";

/** The small window behind the icon: a field for text that is not on a page. */

const x = t.extension;
const root = make("main");
document.documentElement.lang = language;
document.documentElement.dir = dir;
document.head.append(make("style", {}, STYLE));
document.body.className = "box";

const account = make("div");
const drawAccount = async () => {
  const email = await readEmail();
  if (email) {
    account.replaceChildren(make("p", { className: "small" }, `${x.signedInAs.replace("{email}", email)} `, button(t.word.signOut, () => signOut().then(drawAccount), "ghost")));
    return;
  }
  const name = make("input", { type: "email", required: true, autocomplete: "username", placeholder: t.labels.email, label: t.labels.email });
  const password = make("input", { type: "password", required: true, autocomplete: "current-password", placeholder: t.labels.password, label: t.labels.password });
  const failed = make("p", { className: "small", role: "alert" });
  const send = make("button", { type: "submit", className: "main" }, t.nav.login);
  const form = make("form", {
    onsubmit: async (event) => {
      event.preventDefault();
      send.disabled = true;
      const isIn = await signIn(name.value.trim(), password.value).catch(() => false);
      send.disabled = false;
      if (isIn) drawAccount();
      else failed.textContent = t.word.signInFailed;
    },
  }, make("p", { className: "small" }, t.word.signInWhy), name, password, failed, make("div", { className: "actions" }, send), make("p", { className: "small" }, x.signInGoogle));
  account.replaceChildren(make("details", {}, make("summary", { className: "small" }, t.nav.login), form));
};

const start = async (text = "") => {
  const field = make("textarea", { value: text, placeholder: x.paste, label: t.editor.yourText, dir: "auto", maxLength: REQUEST_CHARS });
  const result = make("div");
  const run = async () => {
    const original = field.value.trim();
    if (!original) { field.focus(); return; }
    root.replaceChildren(result);
    showBusy(result);
    const answer = await correct(original);
    if ("failure" in answer) showFailure(result, answer.failure, answer.reason, run);
    else showResult(result, { original, corrected: answer.text, remaining: answer.remaining, extra: button(x.again, () => start()) });
  };
  field.addEventListener("keydown", (event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) run(); });
  const shortcut = (await chrome.commands.getAll()).find(({ name }) => name === "correct")?.shortcut;
  root.replaceChildren(
    field,
    make("div", { className: "actions" }, button(t.editor.fix, run, "main"), make("a", { className: "plain", href: "https://grammabg.com", target: "_blank", rel: "noopener" }, x.open)),
    make("p", { className: "small" }, x.private),
    make("p", { className: "small" }, shortcut ? x.howTo.replace("{shortcut}", shortcut) : x.howTo.replace(/[,،，][^,،，]*\{shortcut\}[^.。]*/, "")),
    account,
  );
  field.focus();
  if (text) run();
};

document.body.append(make("header", {}, make("b", {}, "Gramma", make("i", {}, "BG"))), root);
drawAccount();
// A text from a page where the panel cannot open waits here.
chrome.storage.session.get("waiting").then(async ({ waiting }) => {
  await chrome.storage.session.remove("waiting");
  if (typeof waiting === "string" && waiting.length > REQUEST_CHARS) showNote(root, x.tooLong);
  else start(typeof waiting === "string" ? waiting : "");
});
