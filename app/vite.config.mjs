// Builds the React pages in app/ into dist/app/, which server.mjs serves at /__resume-preview/app/.
// `npm run app:build` runs it, and npm's `prepare` runs that on install and before packing.
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export const outDir = fileURLToPath(new URL("../dist/app/", import.meta.url));

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  envDir: false,
  publicDir: false,
  base: "/__resume-preview/app/",
  plugins: [react()],
  build: {
    outDir,
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        dashboard: fileURLToPath(new URL("dashboard/main.tsx", import.meta.url)),
        editor: fileURLToPath(new URL("editor/main.tsx", import.meta.url)),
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
