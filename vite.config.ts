import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import fs from "fs";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { languagePages } from "./scripts/language-pages";

/** The files that read scanned pages. They are served as they are, under /scan, and load only when they are needed. */
const SCAN_FILES = [
  "tesseract.js/dist/worker.min.js",
  "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
  "tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js",
  "@tesseract.js-data/bul/4.0.0_best_int/bul.traineddata.gz",
  "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
].map((file) => path.resolve(__dirname, "node_modules", file));

const scanFiles = (): Plugin => ({
  name: "scan-files",
  configureServer(server) {
    server.middlewares.use("/scan", (req, res, next) => {
      const file = SCAN_FILES.find((f) => path.basename(f) === path.basename((req.url ?? "").split("?")[0]));
      if (!file) return next();
      if (file.endsWith(".js")) res.setHeader("Content-Type", "text/javascript");
      fs.createReadStream(file).pipe(res);
    });
  },
  generateBundle() {
    for (const file of SCAN_FILES) this.emitFile({ type: "asset", fileName: `scan/${path.basename(file)}`, source: fs.readFileSync(file) });
  },
});

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), scanFiles(), languagePages(), mode === "development" && componentTagger()].filter(Boolean),
  build: {
    // The second page is the pane of the Word add-in.
    rollupOptions: { input: [path.resolve(__dirname, "index.html"), path.resolve(__dirname, "word.html")] },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
}));
