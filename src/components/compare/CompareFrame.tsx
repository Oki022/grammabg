import { useEffect, useRef } from "react";
import { ChevronsLeftRight } from "lucide-react";
import type { Side } from "./Flip";

/** Half the width of the invisible slider thumb. The line keeps this distance, so its handle is never cut off. */
const EDGE = 22;
/** How wide the stretch is in which the letters turn. */
const BAND = 120;
const MAX_TILT = 5;

const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n));

interface Piece {
  element: HTMLElement;
  side: Side;
  /** Its middle, in pixels from the left edge of the sheet. */
  x: number;
  turned: number;
}

interface CompareFrameProps {
  label: string;
  before: string;
  after: string;
  /** Arabic is read from the right, so there the first text stands on the right. */
  mirrored?: boolean;
  children: React.ReactNode;
}

/**
 * A sheet of paper with a line across it. Everything marked with <Flip> turns from the first text into the second
 * where the line passes. The line follows the scrolling of the page until the visitor takes hold of it.
 */
const CompareFrame = ({ label, before, after, mirrored = false, children }: CompareFrameProps) => {
  const stage = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const beforeTag = useRef<HTMLSpanElement>(null);
  const afterTag = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const [paper, range] = [sheet.current!, slider.current!];
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let pieces: Piece[] = [];
    let width = 0;
    let held = false;
    /** How much of the first text is still there: 1 at the start, 0 when everything has turned. */
    let share = calm ? 0.5 : 1;
    let drawn = -1;
    const tilt = { x: 0, y: 0, toX: 0, toY: 0 };

    /** Where the line stands, from 0 at the left edge to 1 at the right one. */
    const place = () => (mirrored ? 1 - share : share);
    /** The share the visitor chose with the slider. */
    const chosen = () => (mirrored ? 1 - Number(range.value) / 1000 : Number(range.value) / 1000);
    /** The share for this position of the page: all has turned when the sheet stands a little above the middle. */
    const scrolled = () => {
      const box = stage.current!.getBoundingClientRect();
      return clamp(((box.top + box.height / 2) / window.innerHeight - 0.34) / 0.46);
    };

    const measure = () => {
      paper.style.transform = "none";
      const box = paper.getBoundingClientRect();
      width = box.width;
      pieces = Array.from(paper.querySelectorAll<HTMLElement>("[data-flip]"), (element) => {
        const own = element.getBoundingClientRect();
        return { element, side: element.dataset.flip as Side, x: own.left + own.width / 2 - box.left, turned: -1 };
      });
      drawn = -1;
    };

    const draw = () => {
      const at = EDGE + place() * (width - 2 * EDGE);
      line.current!.style.transform = `translateX(${at}px)`;
      // Near the edges the turning runs ahead of the line, so that both ends show one whole text.
      const middle = at + BAND * 0.7 * (clamp((place() - 0.86) / 0.14) - clamp((0.14 - place()) / 0.14));
      for (const piece of pieces) {
        const passed = clamp(0.5 + ((piece.x - middle) / BAND) * (mirrored ? -1 : 1));
        if (Math.abs(passed - piece.turned) < 0.004 && (passed === piece.turned || (passed > 0 && passed < 1))) continue;
        piece.turned = passed;
        const turned = passed * passed * (3 - 2 * passed);
        const away = piece.side === "before" ? turned : turned - 1;
        const { style } = piece.element;
        style.opacity = String(clamp(1 - Math.abs(away) * 1.5));
        // Squeezed instead of really turned: it looks the same on letters this small and is much less work to draw.
        style.transform = away ? `translateY(${-away * 0.6}em) skewX(${away * -12}deg) scaleY(${Math.max(0.05, Math.cos(away * 1.6))})` : "";
        style.color = piece.side === "after" && away ? "#127a49" : "";
      }
      beforeTag.current!.style.opacity = share > 0.24 ? "1" : "0";
      afterTag.current!.style.opacity = share < 0.76 ? "1" : "0";
      drawn = share;
    };

    let raf = 0;
    let last = 0;
    const step = (now: number) => {
      raf = requestAnimationFrame(step);
      const time = Math.min(0.05, (now - last) / 1000);
      last = now;
      const aim = held ? chosen() : scrolled();
      share += (aim - share) * (1 - Math.exp(-time * (held ? 26 : 8)));
      if (Math.abs(aim - share) < 0.0008) share = aim;
      if (Math.abs(share - drawn) > 0.0004) {
        draw();
        if (!held) range.value = String(place() * 1000);
      }

      const ease = 1 - Math.exp(-time * 9);
      tilt.x += (tilt.toX - tilt.x) * ease;
      tilt.y += (tilt.toY - tilt.y) * ease;
      const still = Math.abs(tilt.x) + Math.abs(tilt.y) < 0.02 && !tilt.toX && !tilt.toY;
      paper.style.transform = still ? "none" : `perspective(1100px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`;
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || calm) return;
      const box = stage.current!.getBoundingClientRect();
      tilt.toY = ((event.clientX - box.left) / box.width - 0.5) * 2 * MAX_TILT;
      tilt.toX = -((event.clientY - box.top) / box.height - 0.5) * 2 * MAX_TILT;
    };
    const onLeave = () => { tilt.toX = tilt.toY = 0; };
    const onInput = () => {
      held = true;
      if (!calm) return;
      share = chosen();
      draw();
    };
    // The finger wanted to scroll the page, not to move the line.
    const onCancel = () => { held = false; };

    const area = stage.current!;
    measure();
    draw();
    range.value = String(place() * 1000);
    const sizes = new ResizeObserver(() => { measure(); draw(); });
    sizes.observe(area);
    document.fonts?.ready.then(() => { measure(); draw(); });
    const seen = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(raf);
      if (!entry.isIntersecting || calm) return;
      last = performance.now();
      raf = requestAnimationFrame(step);
    });
    seen.observe(area);
    range.addEventListener("input", onInput);
    range.addEventListener("pointercancel", onCancel);
    area.addEventListener("pointermove", onMove);
    area.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(raf);
      sizes.disconnect();
      seen.disconnect();
      range.removeEventListener("input", onInput);
      range.removeEventListener("pointercancel", onCancel);
      area.removeEventListener("pointermove", onMove);
      area.removeEventListener("pointerleave", onLeave);
    };
  }, [mirrored]);

  const tag = "absolute bottom-3 rounded-md px-2 py-0.5 text-xs font-semibold text-white transition-opacity duration-200";
  return (
    <div ref={stage} dir="ltr">
      <div
        ref={sheet}
        className="relative aspect-[10/11] rounded-lg bg-white shadow-[0_1px_2px_rgb(10_40_25/0.12),0_18px_50px_-20px_rgb(10_40_25/0.35)] ring-1 ring-black/10 sm:aspect-[10/9.4]"
      >
        <div className="h-full overflow-hidden rounded-lg" aria-hidden="true">{children}</div>
        <span ref={beforeTag} className={`${tag} bg-[#17231d] ${mirrored ? "right-3" : "left-3"}`}>{before}</span>
        <span ref={afterTag} className={`${tag} bg-[#127a49] ${mirrored ? "left-3" : "right-3"}`}>{after}</span>
        <div ref={line} className="pointer-events-none absolute inset-y-0 left-0">
          <span className="absolute inset-y-0 -left-14 w-28 bg-[linear-gradient(90deg,transparent,rgb(18_122_73/0.1),transparent)]" />
          <span className="absolute inset-y-0 -left-px w-0.5 bg-[#127a49]" />
          <span className="absolute top-[78%] grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#127a49] text-white shadow-lg">
            <ChevronsLeftRight className="h-5 w-5" />
          </span>
        </div>
        <input
          ref={slider}
          type="range"
          min={0}
          max={1000}
          step={5}
          defaultValue={500}
          aria-label={label}
          className="compare-range absolute inset-0 h-full w-full cursor-ew-resize"
        />
      </div>
    </div>
  );
};

export default CompareFrame;
