// Reads the answer the way the server does: both prompts answer in JSON, the tests compare the corrected text.
import { readJson } from "../../supabase/functions/fix-text/prompts.ts";

export default (output) => {
  const answer = typeof output === "string" ? readJson(output) : output;
  const corrected = answer.finalText ?? (answer.paragraphs?.length === 1 ? answer.paragraphs[0].corrected : undefined);
  if (typeof corrected !== "string") throw new Error("The answer holds no corrected text");
  return corrected;
};
