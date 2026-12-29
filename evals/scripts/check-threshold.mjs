#!/usr/bin/env node
/**
 * Reads a promptfoo JSON result file and fails the build when the pass rate of ANY prompt
 * drops below a threshold.
 *
 * Usage:  node scripts/check-threshold.mjs results.json 0.85
 *
 * Why this exists: `promptfoo eval` exits non-zero as soon as a single assertion fails. For a nightly
 * quality gate we want a tolerance band — one flaky case should not turn the pipeline red, a real
 * regression should. Each prompt has to reach the threshold alone, so that a good one cannot hide a bad one.
 */

import fs from "node:fs";

const file = process.argv[2] ?? "results.json";
const threshold = Number(process.argv[3] ?? 0.85);

const stop = (reason) => {
  console.error(`[evals] FAIL — ${reason}`);
  process.exit(1);
};

if (!(threshold > 0 && threshold <= 1)) stop(`"${process.argv[3]}" is no threshold between 0 and 1.`);
if (!fs.existsSync(file)) stop(`result file not found: ${file}`);

const data = JSON.parse(fs.readFileSync(file, "utf8"));
const rows = data?.results?.results ?? data?.results;
if (!Array.isArray(rows) || rows.length === 0) stop("could not read any results from the file.");

const prompts = new Map();
for (const row of rows) {
  const name = row.prompt?.label ?? `prompt ${row.promptIdx ?? 0}`;
  const entry = prompts.get(name) ?? { passed: 0, total: 0, failed: [] };
  entry.total++;
  // A request that ended in an error did not pass either.
  if (row.success) entry.passed++;
  else entry.failed.push(row.testCase?.description ?? row.description ?? "unnamed case");
  prompts.set(name, entry);
}

const percent = (value) => `${(value * 100).toFixed(1)}%`;
const below = [];
console.log(`\nThreshold: ${percent(threshold)}`);
for (const [name, { passed, total, failed }] of prompts) {
  const rate = passed / total;
  if (rate < threshold) below.push(name);
  console.log(`\n${rate < threshold ? "FAIL" : "ok  "}  ${name}: ${passed}/${total} (${percent(rate)})`);
  // With --repeat the same case can fail more than once.
  for (const description of new Set(failed)) {
    const times = failed.filter((other) => other === description).length;
    console.log(`        - ${description}${times > 1 ? ` (${times} times)` : ""}`);
  }
}
console.log("");

if (below.length) stop(`below the threshold: ${below.join(", ")}`);
console.log("[evals] PASS — quality gate met.");
