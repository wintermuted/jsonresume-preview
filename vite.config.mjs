// The repository's development server (`npm run dev`). The published command uses cli.mjs.
import { defineConfig } from "vite";
import { standaloneOptions } from "./dev-preview/standalone.mjs";
import { previewConfig } from "./server.mjs";

export default defineConfig(async () =>
  previewConfig({ ...(await standaloneOptions("example.json")), dev: true }),
);
