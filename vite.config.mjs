// The repository's development server (`npm run dev`). The published command uses cli.mjs.
import { build, defineConfig } from "vite";
import appConfig from "./app/vite.config.mjs";
import { standaloneOptions } from "./dev-preview/standalone.mjs";
import { previewConfig } from "./server.mjs";

const appWatcher = Symbol.for("jsonresume-preview.appWatcher");

export default defineConfig(async ({ command }) => {
  // Rebuild the React pages as they change; the server reloads open pages after each build.
  // Vite reloads this file when it restarts, so start the watcher only once per process.
  if (command === "serve" && !globalThis[appWatcher]) {
    globalThis[appWatcher] = await build({
      ...appConfig,
      configFile: false,
      logLevel: "warn",
      build: { ...appConfig.build, watch: {} },
    });
  }
  return previewConfig({ ...(await standaloneOptions("example.json")), dev: true });
});
