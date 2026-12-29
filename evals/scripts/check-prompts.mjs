#!/usr/bin/env node
/**
 * Stops when Cyrillic letters in the prompts or in the test cases are damaged. Costs nothing: no model is called.
 *
 * Usage:  node scripts/check-prompts.mjs
 *
 * Why this exists: in December 2026 an editor saved the prompts in a wrong encoding. The model still answered,
 * the evals stayed green, and the live prompt taught Bulgarian with unreadable examples.
 */

import fs from "node:fs";
import { explainPrompt } from "../../supabase/functions/fix-text/explain.ts";
import { paragraphsRequest, readBackPrompt, textRequest } from "../../supabase/functions/fix-text/prompts.ts";

// Bulgarian has no ы, э and ё. Damaged text always brings letters or signs from outside this list.
const ALLOWED = /[\n\r\t -~А-ЪЬЮЯа-ъьюя§№€–—…→„“”«»’─]/u;

const problemsIn = (text) => {
  const problems = [];
  text.split("\n").forEach((line, index) => {
    const strange = [...line].filter((sign) => !ALLOWED.test(sign));
    if (strange.length) problems.push(`line ${index + 1}: unexpected ${[...new Set(strange)].map((sign) => `U+${sign.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`).join(", ")}`);
    if (/\?{3,}/.test(line)) problems.push(`line ${index + 1}: letters were replaced with question marks`);
  });
  return problems;
};

const sources = {
  "text prompt": [textRequest("").system, "Уважаема госпожо Димитрова,"],
  "document prompt": [paragraphsRequest([""]).system, "Уважаема госпожо Димитрова,"],
  "read back prompt": [readBackPrompt("English")],
  "letter prompt": [explainPrompt("English", "2026-01-01")],
  "test cases": [fs.readFileSync(new URL("../tests/cases.yaml", import.meta.url), "utf8"), "Във всички случаи"],
};

let failed = false;
for (const [name, [text, mustContain = ""]] of Object.entries(sources)) {
  const problems = problemsIn(text);
  if (!text.includes(mustContain)) problems.push(`"${mustContain}" is missing`);
  console.log(`${problems.length ? "BROKEN" : "ok    "}  ${name}`);
  for (const problem of problems.slice(0, 10)) console.error(`        ${problem}`);
  failed ||= problems.length > 0;
}
if (failed) process.exit(1);
