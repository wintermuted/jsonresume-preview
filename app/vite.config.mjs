// Builds the React pages in app/ into dist/app/, which server.mjs serves at /__resume-preview/app/.
// `npm run app:build` runs it, and npm's `prepare` runs that on install and before packing.
import react from "@vitejs/plugin-react";
import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { defineConfig } from "vite";

export const outDir = fileURLToPath(new URL("../dist/app/", import.meta.url));
/** The prerendered home and docs pages, and the fragments the project site includes. */
export const htmlDir = path.join(outDir, "html");
const pagesDir = fileURLToPath(new URL("pages/", import.meta.url));

// The home and docs pages are React components rendered to static HTML. A separate Node process
// renders them after each build, so a watch build picks up their latest code.
function prerender() {
  return {
    name: "prerender-pages",
    async buildStart() {
      for (const file of await readdir(pagesDir))
        if (file.endsWith(".tsx")) this.addWatchFile(path.join(pagesDir, file));
    },
    async closeBundle() {
      await promisify(execFile)(process.execPath, [
        "--import",
        new URL("node/register-tsx.ts", import.meta.url).href,
        path.join(pagesDir, "prerender.ts"),
        htmlDir,
      ]);
    },
  };
}

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  envDir: false,
  publicDir: false,
  base: "/__resume-preview/app/",
  plugins: [react(), prerender()],
  build: {
    outDir,
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        dashboard: fileURLToPath(new URL("dashboard/main.tsx", import.meta.url)),
        editor: fileURLToPath(new URL("editor/main.tsx", import.meta.url)),
        pages: fileURLToPath(new URL("pages/main.ts", import.meta.url)),
      },
      output: {
        // Pages load their entry by a fixed name; shared code gets a content hash.
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
        // Names the shared React chunk after what it holds, not the first module it imports.
        codeSplitting: {
          groups: [
            { name: "react", test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
});
