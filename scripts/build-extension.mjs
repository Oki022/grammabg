// Builds the Chrome extension into dist-extension/ and packs it for the Chrome Web Store.
import { build } from "esbuild";
import JSZip from "jszip";
import fs from "node:fs";
import path from "node:path";
import { loadEnv } from "vite";

const OUT = "dist-extension";
const env = loadEnv("production", process.cwd(), "VITE_");
if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_PUBLISHABLE_KEY) throw new Error("VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are missing.");

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync("extension/public", OUT, { recursive: true });

const options = {
  bundle: true,
  minify: true,
  charset: "utf8",
  target: "chrome114",
  tsconfig: "tsconfig.app.json",
  outdir: OUT,
  logLevel: "warning",
  // Both are public: every visitor of the site gets them too.
  define: { SUPABASE_URL: JSON.stringify(env.VITE_SUPABASE_URL), SUPABASE_KEY: JSON.stringify(env.VITE_SUPABASE_PUBLISHABLE_KEY) },
};
await build({ ...options, entryPoints: ["extension/src/background.ts", "extension/src/popup.ts"], format: "esm" });
await build({ ...options, entryPoints: ["extension/src/panel.ts"], format: "iife" });

const zip = new JSZip();
for (const entry of fs.readdirSync(OUT, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const file = path.join(entry.parentPath, entry.name);
  zip.file(path.relative(OUT, file).replaceAll("\\", "/"), fs.readFileSync(file));
}
const { version } = JSON.parse(fs.readFileSync(`${OUT}/manifest.json`, "utf8"));
const file = `dist-extension-${version}.zip`;
fs.writeFileSync(file, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
console.log(`${OUT}/ and ${file} are ready.`);
