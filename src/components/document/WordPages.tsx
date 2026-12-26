import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { isEdit } from "@/lib/document/edits";
import type { WordFile } from "@/lib/document/docx";
import { markDelay, PAGE_GAP, type PageViewHandle, type PageViewProps } from "./types";

/** The styles live beside the document, so that neither the site nor the document can change the look of the other. */
const STYLES = `
:host { all: initial; display: block; }
.scaler { transform-origin: 0 0; }
.docx-wrapper { background: none !important; padding: 0 !important; display: block !important; }
.docx-wrapper > section.docx {
  background: #fff; color: #000; margin: 0 0 ${PAGE_GAP}px !important; box-sizing: border-box;
  box-shadow: 0 1px 2px rgb(10 40 25 / .14), 0 10px 30px -14px rgb(10 40 25 / .3) !important;
}
ins, del { text-decoration: none; }
del[data-change] { display: none; }
ins[data-change], del[data-change] {
  border-radius: 2px; cursor: pointer; box-decoration-break: clone; -webkit-box-decoration-break: clone;
  transition: background-color .15s, box-shadow .15s;
}
ins[data-change] { background: #c9f2dc; box-shadow: 0 1.5px 0 #12804c; animation: mark .5s ease-out backwards; }
ins[data-change]:hover, [data-active] { box-shadow: 0 0 0 2px #12804c !important; }
/* A removed word has nothing to stand in its place, so it stays visible, crossed out. */
del[data-alone] { display: inline; background: #fde3e1; color: #a3261d; text-decoration: line-through; }
ins[data-off] { display: none; }
del[data-off] { display: inline; background: #e9ecea; color: inherit; text-decoration: none; }
.original ins[data-change] { display: none; }
.original del[data-change] { display: inline; background: #fde3e1; box-shadow: 0 1.5px 0 #c9362b; color: inherit; text-decoration: none; }
[data-finding] { background: #ffe9b0; box-shadow: 0 1.5px 0 #c98a12; }
/* Written by the user, and still not right. */
ins[data-change][data-finding] { background: #ffe9b0; box-shadow: 0 1.5px 0 #c98a12; }
[data-finding][data-can-edit] { cursor: pointer; }
[data-flash] { animation: flash 1.1s ease-out; }
@keyframes mark { from { background: #fff; box-shadow: 0 1.5px 0 transparent; } }
@keyframes flash { 0%, 60% { outline: 3px solid #d99a1c; outline-offset: 4px; } 100% { outline: 3px solid transparent; outline-offset: 4px; } }
@media (prefers-reduced-motion: reduce) { ins[data-change], [data-flash] { animation: none; } }
`;

const flash = (element: Element | undefined) => {
  if (!element) return;
  element.scrollIntoView({ behavior: "smooth", block: "center" });
  element.removeAttribute("data-flash");
  requestAnimationFrame(() => element.setAttribute("data-flash", ""));
};

/** The Word file as it looks in Word, with the corrections marked inside it. */
const WordPages = forwardRef<PageViewHandle, PageViewProps & { file: WordFile }>((props, ref) => {
  const { file, changes, reverted, findings, showOriginal, activeId, onError } = props;
  const host = useRef<HTMLDivElement>(null);
  const scaler = useRef<HTMLDivElement | null>(null);
  const marks = useRef(new Map<number, HTMLElement[]>());
  const select = useRef(props.onSelect);
  select.current = props.onSelect;
  const selectFinding = useRef(props.onSelectFinding);
  selectFinding.current = props.onSelectFinding;
  /** Marks that were already on the page do not appear anew when the user writes in a place. */
  const seen = useRef(new Set<number>());
  const state = useRef({ reverted, showOriginal, activeId });
  state.current = { reverted, showOriginal, activeId };

  const fit = () => {
    const [outer, inner] = [host.current, scaler.current];
    const page = inner?.querySelector<HTMLElement>("section.docx");
    if (!outer || !inner || !page) return;
    // On a phone most of the empty margin is cut off, so that the letters can be read.
    const { paddingLeft, paddingRight } = getComputedStyle(page);
    const cut = outer.clientWidth < 560 ? 0.75 : 0;
    const [left, right] = [parseFloat(paddingLeft) * cut, parseFloat(paddingRight) * cut];
    const visible = page.offsetWidth - left - right;
    const scale = Math.min(1.15, outer.clientWidth / visible);
    inner.style.width = `${page.offsetWidth}px`;
    inner.style.transform = `scale(${scale})`;
    inner.style.marginLeft = `${(outer.clientWidth - visible * scale) / 2 - left * scale}px`;
    outer.style.height = `${inner.offsetHeight * scale}px`;
  };

  const paint = () => {
    scaler.current?.classList.toggle("original", state.current.showOriginal);
    for (const [id, elements] of marks.current) {
      for (const element of elements) {
        element.toggleAttribute("data-off", state.current.reverted.has(id));
        element.toggleAttribute("data-active", state.current.activeId === id);
      }
    }
  };

  useEffect(() => {
    let stale = false;
    (async () => {
      const [{ renderAsync }, blob] = await Promise.all([
        import("docx-preview"),
        file.build(changes, "view", { places: findings }),
      ]);
      const body = document.createElement("div");
      const styles = document.createElement("div");
      await renderAsync(blob, body, styles, { renderChanges: true, ignoreLastRenderedPageBreak: false });
      if (stale || !host.current) return;

      marks.current = new Map();
      let current = -1;
      for (const element of body.querySelectorAll<HTMLElement>('ins, del, [id^="gbg_"], [id^="gbgs_"]')) {
        if (element.id.startsWith("gbgs_")) {
          const index = element.id.slice(5);
          for (let next = element.nextElementSibling; next && next.id !== `gbge_${index}`; next = next.nextElementSibling) {
            // The bookmark of an edit stands here too, and there is nothing in it to see.
            if (next.id) continue;
            next.setAttribute("data-finding", index);
            next.setAttribute("data-can-edit", "");
          }
        } else if (element.id) current = Number(element.id.slice(4));
        else if (current >= 0) {
          element.dataset.change = String(current);
          if (seen.current.has(current)) element.style.animation = "none";
          else element.style.animationDelay = markDelay(isEdit({ id: current }) ? 0 : current);
          marks.current.set(current, [...(marks.current.get(current) ?? []), element]);
        }
      }
      for (const elements of marks.current.values()) {
        if (!elements.some((element) => element.tagName === "INS")) elements.forEach((element) => element.setAttribute("data-alone", ""));
      }

      seen.current = new Set(marks.current.keys());
      const inner = document.createElement("div");
      inner.className = "scaler";
      inner.append(body);
      inner.addEventListener("click", (event) => {
        const target = event.target as Element;
        // Links in the document must not lead the user away from the correction.
        if (target.closest("a")) event.preventDefault();
        const mark = target.closest<HTMLElement>("[data-change]");
        const finding = target.closest<HTMLElement>("[data-finding]");
        if (finding && (!mark || isEdit({ id: Number(mark.dataset.change) }))) selectFinding.current(Number(finding.dataset.finding), finding);
        else if (mark) select.current(Number(mark.dataset.change), mark);
      });
      scaler.current = inner;
      const own = document.createElement("style");
      own.textContent = STYLES;
      const shadow = host.current.shadowRoot ?? host.current.attachShadow({ mode: "open" });
      shadow.replaceChildren(styles, own, inner);
      paint();
      fit();
      // Pictures get their size a little later.
      inner.querySelectorAll("img").forEach((image) => image.addEventListener("load", fit));
    })().catch(() => { if (!stale) onError(); });
    return () => { stale = true; };
    // The page is drawn again only for another document or other corrections.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, changes, findings]);

  useEffect(paint, [reverted, showOriginal, activeId]);

  useEffect(() => {
    const observer = new ResizeObserver(fit);
    observer.observe(host.current!);
    return () => observer.disconnect();
  }, []);

  useImperativeHandle(ref, () => ({
    showChange: (id) => {
      const elements = marks.current.get(id) ?? [];
      const element = elements.find((one) => one.offsetParent !== null);
      element?.scrollIntoView({ behavior: "smooth", block: "center" });
      return element;
    },
    showFinding: (index) => {
      const all = [...(scaler.current?.querySelectorAll<HTMLElement>(`[data-finding="${index}"]`) ?? [])];
      const element = all.find((one) => one.offsetParent !== null);
      flash(element);
      return element;
    },
  }), []);

  return <div ref={host} data-testid="word-pages" className="min-h-[320px] w-full overflow-hidden" />;
});
WordPages.displayName = "WordPages";

export default WordPages;
