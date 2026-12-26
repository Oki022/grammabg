import { touchesData } from "@/lib/document/changes";
import { composeText, diffTexts, type Change } from "@/lib/textDiff";
import type { Remaining } from "@/lib/usage";
import type { Failure } from "./api";
import { make } from "./dom";
import { t } from "./texts";

const SITE = "https://grammabg.com";
const x = t.extension;

export const button = (text: string, onclick: () => void, look = "") => make("button", { type: "button", className: look, onclick }, text);

export const showBusy = (root: HTMLElement) =>
  root.replaceChildren(make("p", { className: "busy", role: "status" }, make("span", { className: "spinner" }), t.editor.fixing));

export const showNote = (root: HTMLElement, note: string) => root.replaceChildren(make("p", { className: "note", role: "alert" }, note));

export const showFailure = (root: HTMLElement, failure: Failure, reason: string | undefined, retry: () => void) => {
  if (failure === "limit") {
    const { dialogs } = t.editor;
    const text = dialogs[reason as "daily" | "long" | "monthly"] ?? dialogs.daily;
    root.replaceChildren(
      make("div", { className: "note", role: "alert" }, make("strong", {}, text.title), make("p", {}, text.desc)),
      make("div", { className: "actions" }, make("a", { className: "main", href: `${SITE}/pricing`, target: "_blank", rel: "noopener" }, dialogs.seePro)),
    );
    return;
  }
  const message = { network: t.errors.network, signedOut: t.errors.unauthorized, generic: t.errors.generic }[failure];
  root.replaceChildren(make("p", { className: "note", role: "alert" }, message), make("div", { className: "actions" }, button(t.word.again, retry, "main")));
};

interface Options {
  original: string;
  corrected: string;
  remaining?: Remaining;
  /** Writes the text back into the page, where that is possible. */
  replace?: (result: string, changes: Change[]) => Promise<boolean>;
  onReplaced?: () => void;
  extra?: HTMLElement;
}

/** The corrected text with every change marked. A mark explains itself and can be turned back. */
export const showResult = (root: HTMLElement, { original, corrected, remaining, replace, onReplaced, extra }: Options) => {
  const diff = diffTexts(original, corrected);
  // Numbers, e-mails and links are never changed.
  const changes = diff.changes.filter((change) => !touchesData(change));
  const reverted = new Set(diff.changes.filter(touchesData).map((change) => change.id));
  const active = () => changes.filter((change) => !reverted.has(change.id));
  const result = () => composeText(diff.corrected, reverted);

  const heading = make("h2", { role: "status" });
  const text = make("div", { className: "text", lang: "bg" });
  const card = make("div", { className: "card" });
  const status = make("p", { className: "small", role: "status" });
  let openId: number | null = null;

  const showCard = () => {
    const change = changes.find(({ id }) => id === openId);
    card.hidden = !change;
    if (!change) return;
    const kind = t.editor.kinds[change.kind];
    const isOff = reverted.has(change.id);
    card.replaceChildren(
      make("strong", {}, kind.label),
      make("p", {}, kind.rule),
      make("p", { className: "pair", lang: "bg" }, make("del", {}, change.original), " ", make("ins", {}, change.corrected)),
      button(isOff ? t.editor.reapply : t.editor.revert, () => {
        if (!reverted.delete(change.id)) reverted.add(change.id);
        draw();
      }),
    );
  };

  const draw = () => {
    const count = active().length;
    heading.textContent = diff.rewritten ? t.editor.done : changes.length === 0 ? t.editor.noFixes : `${count} ${count === 1 ? t.editor.fixOne : t.editor.fixMany}`;
    text.replaceChildren(...diff.corrected.map((part): Node | string => {
      const { change } = part;
      if (!change) return part.text;
      if (touchesData(change)) return change.original;
      const isOff = reverted.has(change.id);
      const mark = button(isOff ? change.original || "·" : part.text, () => {
        openId = openId === change.id ? null : change.id;
        draw();
      }, `mark${isOff ? " off" : ""}${openId === change.id ? " open" : ""}`);
      mark.setAttribute("aria-expanded", String(openId === change.id));
      return mark;
    }));
    showCard();
  };
  draw();

  const copy = button(x.copy, async () => {
    try {
      await navigator.clipboard.writeText(result());
      status.textContent = x.copied;
    } catch {
      status.textContent = t.editor.errors.copy;
    }
  }, replace && changes.length ? "" : "main");
  const actions = make("div", { className: "actions" });
  if (replace && (changes.length || diff.rewritten)) {
    const write = button(x.replace, async () => {
      write.disabled = true;
      const isWritten = await replace(result(), diff.rewritten ? [] : active());
      status.textContent = isWritten ? x.replaced : x.notReplaced;
      copy.className = "main";
      if (!isWritten) return;
      write.remove();
      onReplaced?.();
    }, "main");
    copy.className = "";
    actions.append(write);
  }
  actions.append(copy, ...(extra ? [extra] : []));

  const left = remaining && (remaining.checks === 0 ? t.editor.checksNone : remaining.checks === 1 ? t.editor.checksLeftOne : t.editor.checksLeft.replace("{n}", String(remaining.checks)));
  root.replaceChildren(
    heading,
    ...(diff.rewritten ? [make("p", { className: "small" }, t.editor.rewritten)] : changes.length ? [make("p", { className: "small" }, x.why)] : []),
    text, card, actions, status,
    ...(left ? [make("p", { className: "small" }, left)] : []),
  );
};
