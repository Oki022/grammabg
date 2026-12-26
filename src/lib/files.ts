/** Reading and writing documents. The libraries are large, so each one loads only when it is needed. */

export class ScannedPdfError extends Error {}

export const readDocx = async (file: File): Promise<string> => {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  // mammoth ends every paragraph with two line breaks.
  return value.replace(/\n\n/g, "\n").trim();
};

export const readPdf = async (file: File): Promise<string> => {
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;

  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  let text = "";
  for (let i = 1; i <= pdf.numPages; i++) {
    const { items } = await (await pdf.getPage(i)).getTextContent();
    let lastY: number | null = null;
    for (const item of items) {
      if (!("str" in item)) continue;
      const y = item.transform[5];
      if (lastY !== null && Math.abs(y - lastY) > 5) text += "\n";
      text += `${item.str} `;
      lastY = y;
    }
    text += "\n";
  }

  const letters = text.replace(/\s/g, "");
  const noise = (letters.match(/[<>=@;]/g) || []).length;
  if (!letters || noise / letters.length > 0.1) throw new ScannedPdfError();
  return text.replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").trim();
};

export const toBase64 = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const saveBlob = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const saveDocx = (base64: string, name: string) => {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  saveBlob(
    new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }),
    name,
  );
};

export const saveTxt = (text: string, name: string) =>
  saveBlob(new Blob([text], { type: "text/plain;charset=utf-8" }), name);

const PDF_FONT_URL = "https://fonts.gstatic.com/s/notosans/v42/o-0mIpQlx3QUlC5A4PNB6Ryti20_6n1iPHjcz6L1SoM-jCpoiyD9A99d.ttf";

export const savePdf = async (text: string, name: string) => {
  const { jsPDF } = await import("jspdf");
  const font = await fetch(PDF_FONT_URL);
  if (!font.ok) throw new Error("Font could not be loaded.");
  const bytes = new Uint8Array(await font.arrayBuffer());

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  doc.addFileToVFS("NotoSans-Regular.ttf", btoa(bytes.reduce((out, byte) => out + String.fromCharCode(byte), "")));
  doc.addFont("NotoSans-Regular.ttf", "NotoSans", "normal");
  doc.setFont("NotoSans");
  doc.setFontSize(11);

  const margin = 20;
  const lineHeight = 7;
  const width = doc.internal.pageSize.getWidth() - margin * 2;
  const bottom = doc.internal.pageSize.getHeight() - 15;
  let y = 25;
  for (const line of text.split("\n")) {
    if (!line.trim()) {
      y += lineHeight * 0.5;
      continue;
    }
    for (const wrapped of doc.splitTextToSize(line.trim(), width)) {
      if (y + lineHeight > bottom) {
        doc.addPage();
        y = 25;
      }
      doc.text(wrapped, margin, y);
      y += lineHeight;
    }
  }
  doc.save(name);
};
