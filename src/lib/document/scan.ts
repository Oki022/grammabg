import type { Line, Scheduler, Word } from "tesseract.js";

/**
 * Reads printed text from a picture of a page: a scan or a photo. Everything happens in the browser,
 * the picture is not sent anywhere. The files for it are large, so they load only when a picture is opened.
 */

/** A word on the picture. Places are in pixels of the canvas that was given; `y` is the line the letters stand on. */
export interface ScannedWord {
  text: string;
  x: number;
  y: number;
  width: number;
  /** The size of the letters. */
  size: number;
  /** From 0 to 100. */
  confidence: number;
}

/** A word below this may be read wrong, so nothing is corrected in it. */
export const CLEAR = 88;
const READABLE_LINE = 72;
const READING = `${import.meta.env.BASE_URL}scan`;

let readers: Promise<Scheduler> | null = null;
let closing: ReturnType<typeof setTimeout> | undefined;

const startReaders = async (count: number): Promise<Scheduler> => {
  const { createScheduler, createWorker, OEM } = await import("tesseract.js");
  const scheduler = createScheduler();
  const worker = async () => {
    const reader = await createWorker(["bul", "eng"], OEM.LSTM_ONLY, {
      workerPath: `${READING}/worker.min.js`, workerBlobURL: false, corePath: READING, langPath: READING, errorHandler: () => undefined,
    });
    await reader.setParameters({ user_defined_dpi: "200" });
    scheduler.addWorker(reader);
  };
  await Promise.all(Array.from({ length: count }, worker));
  return scheduler;
};

/** The readers hold a lot of memory, so they are closed a little after the last page. */
const withReaders = async <T>(count: number, work: (scheduler: Scheduler) => Promise<T>): Promise<T> => {
  clearTimeout(closing);
  readers ??= startReaders(count);
  try {
    return await work(await readers);
  } catch (error) {
    const broken = readers;
    readers = null;
    broken?.then((scheduler) => scheduler.terminate()).catch(() => undefined);
    throw error;
  } finally {
    closing = setTimeout(() => {
      readers?.then((scheduler) => scheduler.terminate()).catch(() => undefined);
      readers = null;
    }, 60_000);
  }
};

/** Black where there is ink. Every point is compared with its surroundings, so a shadow does not turn black. */
interface Ink {
  width: number;
  height: number;
  data: Uint8Array;
}

const findInk = (canvas: HTMLCanvasElement): Ink => {
  const { width, height } = canvas;
  const pixels = canvas.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, width, height).data;
  const grey = new Uint8Array(width * height);
  for (let i = 0; i < grey.length; i++) grey[i] = (pixels[i * 4] * 77 + pixels[i * 4 + 1] * 150 + pixels[i * 4 + 2] * 29) >> 8;

  const sums = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += grey[y * width + x];
      sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1] + row;
    }
  }
  const reach = Math.max(12, Math.round(Math.min(width, height) / 40));
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const [top, bottom] = [Math.max(0, y - reach), Math.min(height, y + reach + 1)];
    for (let x = 0; x < width; x++) {
      const [left, right] = [Math.max(0, x - reach), Math.min(width, x + reach + 1)];
      const sum = sums[bottom * (width + 1) + right] - sums[top * (width + 1) + right] - sums[bottom * (width + 1) + left] + sums[top * (width + 1) + left];
      const mean = sum / ((bottom - top) * (right - left));
      if (grey[y * width + x] < mean * 0.82 - 4) data[y * width + x] = 1;
    }
  }
  return { width, height, data };
};

/** How much the lines of text lean, in radians. Straight lines leave the clearest white stripes between them. */
const findTilt = ({ width, height, data }: Ink): number => {
  const step = Math.max(1, Math.round(width / 700));
  const points: [number, number][] = [];
  // The edges of a photo often show the table under the page.
  for (let y = Math.round(height * 0.06); y < height * 0.94; y += step) {
    for (let x = Math.round(width * 0.1); x < width * 0.9; x += step) if (data[y * width + x]) points.push([x, y]);
  }
  if (points.length < 200) return 0;
  const sharpness = (angle: number) => {
    const slope = Math.tan(angle);
    const rows = new Float64Array(Math.ceil(height / step) * 2 + 2);
    for (const [x, y] of points) rows[Math.round((y - x * slope) / step + height / step / 2)]++;
    let out = 0;
    for (let i = 1; i < rows.length; i++) out += (rows[i] - rows[i - 1]) ** 2;
    return out;
  };
  const search = (from: number, to: number, by: number) => {
    let [best, value] = [0, -1];
    for (let degrees = from; degrees <= to + 1e-9; degrees += by) {
      const own = sharpness((degrees * Math.PI) / 180);
      if (own > value) [best, value] = [degrees, own];
    }
    return best;
  };
  const rough = search(-8, 8, 0.5);
  return (search(rough - 0.5, rough + 0.5, 0.1) * Math.PI) / 180;
};

/** Takes the lines of tables away. With them the reader takes the whole table for a picture. */
const removeRules = ({ width, height, data }: Ink) => {
  const clean = (length: number, others: number, at: (along: number, across: number) => number) => {
    const least = Math.round(Math.min(width, height) / 14);
    const has = (along: number, across: number) => across >= 0 && across < others && data[at(along, across)] > 0;
    for (let across = 0; across < others; across++) {
      // In a photo a line is never quite straight, so it may go on in the next row.
      const isLine = (along: number) => has(along, across) || has(along, across + 1);
      let start = 0;
      let gap = 0;
      for (let along = 0; along <= length; along++) {
        if (along < length && isLine(along)) { gap = 0; continue; }
        if (along < length && ++gap <= 3) continue;
        if (along - gap - start >= least) {
          for (let k = start; k < along - gap; k++) {
            // Letters that touch the line are thicker than it and stay.
            let [first, last] = [across, across];
            while (last - first <= 9 && has(k, last + 1)) last++;
            while (last - first <= 9 && has(k, first - 1)) first--;
            if (last - first < 9) for (let d = first; d <= last; d++) if (has(k, d)) data[at(k, d)] = 2;
          }
        }
        start = along + 1;
        gap = 0;
      }
    }
  };
  clean(width, height, (x, y) => y * width + x);
  clean(height, width, (y, x) => y * width + x);
  for (let i = 0; i < data.length; i++) if (data[i] === 2) data[i] = 0;
};

const draw = ({ width, height, data }: Ink): HTMLCanvasElement => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  const image = context.createImageData(width, height);
  for (let i = 0; i < data.length; i++) {
    image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = data[i] ? 0 : 255;
    image.data[i * 4 + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  return canvas;
};

/** The same picture turned around its middle. */
export const turn = (canvas: HTMLCanvasElement, angle: number): HTMLCanvasElement => {
  const out = document.createElement("canvas");
  out.width = canvas.width;
  out.height = canvas.height;
  const context = out.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, out.width, out.height);
  context.translate(out.width / 2, out.height / 2);
  context.rotate(angle);
  context.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return out;
};

/** The angle that makes the lines of the page straight. */
export const straightenBy = (canvas: HTMLCanvasElement): number => {
  const tilt = findTilt(findInk(canvas));
  return Math.abs(tilt) < 0.003 ? 0 : -tilt;
};

/** Latin letters and digits that the reader sees where a small Bulgarian letter stands. */
const TWINS: Record<string, string> = {
  a: "а", c: "с", e: "е", o: "о", p: "р", x: "х", y: "у", n: "п", u: "и", m: "т", k: "к", b: "ъ", g: "д", 3: "з",
  A: "А", B: "В", C: "С", E: "Е", H: "Н", K: "К", M: "М", N: "П", O: "О", P: "Р", T: "Т", X: "Х",
};
const count = (text: string, letters: RegExp) => text.match(letters)?.length ?? 0;
const isBulgarian = (text: string) => count(text, /[а-я]/gi) > count(text, /[a-z]/gi) * 2;

/** Repairs what this reader is known to get wrong in Bulgarian lines, and says which words it cannot be trusted with. */
const repair = (words: Word[], line: string): { text: string; confidence: number }[] =>
  words.map(({ text, confidence }, i) => {
    const next = words[i + 1]?.text ?? "";
    if (/^(Мо|Ме|Мe|Me|Mo|No|Ne|Ng|N|Мв|Хо)\.?$/.test(text) && /^\d/.test(next)) return { text: "№", confidence };
    if (/^[ЕE]$/.test(text) && /^\d[\d., ]*$/.test(words[i - 1]?.text ?? "")) return { text: "€", confidence };
    if (/^[ВB][GСCОO0аa6]\d{2}$/.test(text) && /^[A-Z]{4}/.test(next)) return { text: `BG${text.slice(2)}`, confidence };
    // Addresses and account numbers are Latin for a reason.
    const isCode = /[@/]|\w\.\w|\d{2}/.test(text) || /\d/.test(words[i - 1]?.text ?? "") || /^\d/.test(next);
    if (!/[a-z]/i.test(text) || isCode || !isBulgarian(line)) return { text, confidence };
    const signs = [...text].filter((c) => /[\p{L}\d]/u.test(c));
    if (!signs.every((c) => TWINS[c] || /[а-я]/i.test(c))) return { text, confidence: 0 };
    const repaired = [...text].map((c) => TWINS[c] ?? c).join("");
    // Only a first letter is a real capital, "OT" is "от".
    return { text: repaired.slice(0, 1) + repaired.slice(1).toLowerCase(), confidence: 0 };
  });

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;

const wordsOf = (lines: Line[]): ScannedWord[] => {
  const sizes = lines.map(({ rowAttributes: r }) => (r.rowHeight - Math.abs(r.ascenders) - Math.abs(r.descenders)) * 2);
  return lines.flatMap((line, i) => {
    // What is left of the lines of a table is read as a bar or a point.
    const words = line.words.filter((word) => /[^\s|_:;.,'*=~]/.test(word.text));
    const letters = line.text.replace(/\s/g, "").length;
    if (line.confidence < READABLE_LINE || (letters < 4 && line.confidence < CLEAR)) return [];
    // One line alone is measured badly; the lines around it say how large its letters are.
    const near = median(sizes.slice(Math.max(0, i - 3), i + 4));
    const size = Math.abs(sizes[i] - near) < near * 0.3 ? near : sizes[i];
    const { x0, y0, x1, y1 } = line.baseline;
    const texts = repair(words, line.text);
    return words.map((word, k) => ({
      text: texts[k].text,
      x: word.bbox.x0,
      y: x1 === x0 ? y0 : y0 + ((word.bbox.x0 - x0) / (x1 - x0)) * (y1 - y0),
      width: word.bbox.x1 - word.bbox.x0,
      size,
      confidence: texts[k].confidence,
    }));
  });
};

/** Reads the pages one after the other or side by side. `page` draws a page when its turn comes. */
export const readScans = async (
  count: number,
  page: (index: number) => Promise<HTMLCanvasElement>,
  onPage?: (done: number) => void,
): Promise<ScannedWord[][]> => {
  const parallel = Math.min(count, 3, Math.max(1, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
  return withReaders(parallel, async (scheduler) => {
    const out: ScannedWord[][] = [];
    let next = 0;
    let done = 0;
    const work = async () => {
      while (next < count) {
        const index = next++;
        const canvas = await page(index);
        let ink = findInk(canvas);
        const angle = -findTilt(ink);
        const isTilted = Math.abs(angle) > 0.003;
        if (isTilted) ink = findInk(turn(canvas, angle));
        removeRules(ink);
        const { data } = await scheduler.addJob("recognize", draw(ink), {}, { text: false, blocks: true });
        const lines = (data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines));
        const [middleX, middleY] = [ink.width / 2, ink.height / 2];
        const [cos, sin] = [Math.cos(-angle), Math.sin(-angle)];
        out[index] = wordsOf(lines).map((word) => {
          if (!isTilted) return word;
          const [dx, dy] = [word.x - middleX, word.y - middleY];
          return { ...word, x: middleX + dx * cos - dy * sin, y: middleY + dx * sin + dy * cos };
        });
        onPage?.(++done);
      }
    };
    await Promise.all(Array.from({ length: parallel }, work));
    return out;
  });
};
