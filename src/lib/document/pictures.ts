import { straightenBy, turn } from "./scan";

/** Photos and scans become the pages of a PDF, so that the corrections can be written on them. */

const LONG_SIDE = 2400;
const [A4_SHORT, A4_LONG] = [595, 842];

const drawPicture = async (file: File): Promise<HTMLCanvasElement> => {
  // The browser turns the photo the way the phone was held.
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, LONG_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const context = canvas.getContext("2d")!;
  // A transparent picture would turn black as a JPEG.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const angle = straightenBy(canvas);
  return cutToPaper(angle ? turn(canvas, angle) : canvas);
};

/** Cuts away the table around a sheet of paper. Where the sheet does not stand out clearly, nothing is cut. */
export const cutToPaper = (canvas: HTMLCanvasElement): HTMLCanvasElement => {
  const scale = 240 / Math.max(canvas.width, canvas.height);
  const [width, height] = [Math.round(canvas.width * scale), Math.round(canvas.height * scale)];
  const small = document.createElement("canvas");
  small.width = width;
  small.height = height;
  const context = small.getContext("2d", { willReadFrequently: true })!;
  context.filter = "blur(1.5px)";
  context.drawImage(canvas, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height).data;
  const at = (i: number) => [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]];

  // Grows from the middle over everything that changes slowly, so that a shadow on the paper does not stop it.
  const isPaper = new Uint8Array(width * height);
  const queue: number[] = [];
  for (let y = Math.round(height * 0.3); y < height * 0.7; y++) {
    for (let x = Math.round(width * 0.3); x < width * 0.7; x++) {
      isPaper[y * width + x] = 1;
      queue.push(y * width + x);
    }
  }
  while (queue.length) {
    const i = queue.pop()!;
    const [r, g, b] = at(i);
    const x = i % width;
    for (const next of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
      if (next < 0 || next >= isPaper.length || isPaper[next]) continue;
      const [nr, ng, nb] = at(next);
      if (Math.abs(nr - r) + Math.abs(ng - g) + Math.abs(nb - b) > 24) continue;
      isPaper[next] = 1;
      queue.push(next);
    }
  }
  const share = (along: number, across: number, index: (k: number) => number) => {
    let sum = 0;
    for (let k = 0; k < along; k++) sum += isPaper[index(k)];
    return sum / along > 0.5 && across >= 0;
  };
  const rows = Array.from({ length: height }, (_, y) => share(width, y, (x) => y * width + x));
  const columns = Array.from({ length: width }, (_, x) => share(height, x, (y) => y * width + x));
  const [top, bottom, left, right] = [rows.indexOf(true), rows.lastIndexOf(true), columns.indexOf(true), columns.lastIndexOf(true)];
  const area = ((right - left) * (bottom - top)) / (width * height);
  if (top < 0 || left < 0 || area < 0.35 || area > 0.97) return canvas;

  const out = document.createElement("canvas");
  out.width = Math.round((right - left + 1) / scale);
  out.height = Math.round((bottom - top + 1) / scale);
  out.getContext("2d")!.drawImage(canvas, -Math.round(left / scale), -Math.round(top / scale));
  return out;
};

export const picturesToPdf = async (pages: HTMLCanvasElement[]): Promise<ArrayBuffer> => {
  const { PDFDocument } = await import("@cantoo/pdf-lib");
  const pdf = await PDFDocument.create();
  for (const canvas of pages) {
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((made) => (made ? resolve(made) : reject(new Error("The picture could not be saved."))), "image/jpeg", 0.85));
    const width = canvas.width > canvas.height ? A4_LONG : A4_SHORT;
    const height = (canvas.height / canvas.width) * width;
    pdf.addPage([width, height]).drawImage(await pdf.embedJpg(await blob.arrayBuffer()), { x: 0, y: 0, width, height });
  }
  return (await pdf.save()).slice().buffer as ArrayBuffer;
};

export const photosToPdf = async (files: File[]): Promise<ArrayBuffer> => {
  const pages: HTMLCanvasElement[] = [];
  for (const file of files) pages.push(await drawPicture(file));
  return picturesToPdf(pages);
};
