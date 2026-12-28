import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { isEdit } from "@/lib/document/edits";
import type { PdfFile, PdfNote } from "@/lib/document/pdf";
import { cn } from "@/lib/utils";
import { markDelay, PAGE_GAP, type PageViewHandle, type PageViewProps } from "./types";

/** The pages of the PDF. The wrong words are underlined and the right ones are written beside them. */
const PdfPages = forwardRef<PageViewHandle, PageViewProps & { file: PdfFile }>((props, ref) => {
  const { file, changes, findings } = props;
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const notes = useMemo(() => file.notes(changes), [file, changes]);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.min(920, entry.contentRect.width)));
    observer.observe(host.current!);
    return () => observer.disconnect();
  }, []);

  useImperativeHandle(ref, () => ({
    showChange: (id) => {
      const element = host.current?.querySelector(`[data-change="${id}"]`) ?? undefined;
      element?.scrollIntoView({ behavior: "smooth", block: "center" });
      return element;
    },
    showFinding: (index) => {
      const element = host.current?.querySelector(`[data-finding="${index}"]`) ?? undefined;
      element?.scrollIntoView({ behavior: "smooth", block: "center" });
      element?.classList.remove("finding-flash");
      requestAnimationFrame(() => element?.classList.add("finding-flash"));
      return element;
    },
  }), []);

  const boxes = useMemo(() => findings.map((finding) => file.boxes(finding.block, finding.start, finding.end)), [file, findings]);

  return (
    <div ref={host} data-testid="pdf-pages" className="flex min-h-[320px] w-full flex-col items-center" style={{ gap: PAGE_GAP }}>
      {width > 0 && file.pageSizes.map((size, i) => (
        <Page
          key={i}
          {...props}
          page={i + 1}
          width={width}
          scale={width / size.width}
          height={(width / size.width) * size.height}
          notes={notes.filter((note) => note.boxes.some((box) => box.page === i + 1))}
          findingBoxes={boxes}
        />
      ))}
    </div>
  );
});
PdfPages.displayName = "PdfPages";

interface PageProps extends PageViewProps {
  file: PdfFile;
  page: number;
  width: number;
  height: number;
  scale: number;
  notes: PdfNote[];
  findingBoxes: ReturnType<PdfFile["boxes"]>[];
}

const Page = ({ findings, file, page, width, height, scale, notes, findingBoxes, reverted, showOriginal, activeId, onSelect, onSelectFinding, onError }: PageProps) => {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [toView, setToView] = useState<((x: number, y: number) => [number, number]) | null>(null);

  useEffect(() => {
    let stale = false;
    file.toView(page).then((convert) => { if (!stale) setToView(() => convert); }, () => undefined);
    return () => { stale = true; };
  }, [file, page]);

  // A page is drawn when it comes near the screen, so that a long file opens at once.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || !canvas.current) return;
      observer.disconnect();
      file.renderPage(page, canvas.current, width).catch(onError);
    }, { rootMargin: "600px 0px" });
    observer.observe(frame.current!);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, page, width]);

  const at = (x: number, y: number) => {
    const [left, top] = toView!(x, y);
    return { left: left * scale, top: top * scale };
  };

  return (
    <div
      ref={frame}
      className="relative shrink-0 overflow-hidden bg-white shadow-[0_1px_2px_rgb(10_40_25/0.14),0_10px_30px_-14px_rgb(10_40_25/0.3)]"
      style={{ width, height }}
    >
      <canvas ref={canvas} className="h-full w-full" />
      {toView && findingBoxes.map((boxes, index) => boxes.filter((box) => box.page === page).map((box, k) => (
        <button
          key={`f${index}-${k}`}
          type="button"
          tabIndex={-1}
          aria-label={findings[index].text}
          onClick={(ev) => onSelectFinding(index, ev.currentTarget)}
          data-finding={index}
          className="absolute rounded-sm bg-[#f5b93a]/35 ring-1 ring-[#c98a12]"
          style={{ ...at(box.x, box.y + box.size * 0.85), width: box.width * scale, height: box.size * 1.12 * scale }}
        />
      )))}
      {toView && notes.map((note) => {
        const isOff = reverted.has(note.id);
        const isActive = activeId === note.id;
        const animation = { animationDelay: markDelay(isEdit(note) ? 0 : note.id) };
        return (
          <span key={note.id}>
            {note.boxes.filter((box) => box.page === page).map((box, k) => (
              <button
                key={k}
                type="button"
                tabIndex={-1}
                data-change={note.id}
                aria-label={note.text}
                onClick={(ev) => onSelect(note.id, ev.currentTarget)}
                className={cn(
                  "pdf-mark absolute rounded-sm border-b-2 transition-colors",
                  isOff ? "border-transparent bg-black/10" : "border-[#c9362b] bg-[#f0564a]/15 hover:bg-[#f0564a]/25",
                  isActive && "ring-2 ring-[#12804c]",
                )}
                style={{
                  ...at(box.x, box.y + box.size * 0.8),
                  width: Math.max(box.width * scale, 6),
                  height: box.size * 1.04 * scale,
                  ...animation,
                }}
              />
            ))}
            {!isOff && !showOriginal && note.place !== "none" && note.page === page && (
              <button
                type="button"
                tabIndex={-1}
                aria-hidden="true"
                onClick={(ev) => onSelect(note.id, ev.currentTarget)}
                className="pdf-mark absolute -translate-y-[80%] whitespace-nowrap font-semibold leading-none text-[#0c6b3d]"
                style={{ ...at(note.x, note.y), fontSize: note.size * scale, ...animation }}
              >
                {note.text}
              </button>
            )}
          </span>
        );
      })}
    </div>
  );
};

export default PdfPages;
