import fontUrl from "@/assets/fonts/NotoSans-Cyrillic.ttf?url";
import { visitAction } from "@/lib/visit";

/** Saving results as files. */

export const saveBlob = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  visitAction("download");
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const saveTxt = (text: string, name: string) =>
  saveBlob(new Blob([text], { type: "text/plain;charset=utf-8" }), name);

export const savePdf = async (text: string, name: string) => {
  const { jsPDF } = await import("jspdf");
  const font = await fetch(fontUrl);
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
  visitAction("download");
};
