import { touchesData } from "@/lib/document/changes";
import { composeText, diffTexts } from "@/lib/textDiff";

/** Numbers and links come back as the user wrote them, whatever the corrector answered. */
export const protectData = (source: string, output: string) => {
  const { changes, corrected, rewritten } = diffTexts(source, output);
  const unsafe = changes.filter(touchesData);
  return rewritten || !unsafe.length ? output : composeText(corrected, new Set(unsafe.map((change) => change.id)));
};
