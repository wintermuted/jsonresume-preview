// Preloaded with --import, by `npm test` and by the app build's prerender step, so Node can import
// .tsx components. Node can strip types from .ts files, but not compile JSX, so this compiles .tsx
// with the transform Vite's bundler, rolldown, uses for the app build.
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { transformSync } from "rolldown/utils";

registerHooks({
  load(url, context, nextLoad) {
    if (!url.startsWith("file:") || !url.endsWith(".tsx")) return nextLoad(url, context);
    const filename = fileURLToPath(url);
    const { code, errors } = transformSync(filename, readFileSync(filename, "utf8"), {
      lang: "tsx",
      jsx: { runtime: "automatic" },
    });
    if (errors.length) throw new Error(`Could not compile ${filename}: ${errors[0].message}`);
    return { format: "module", source: code, shortCircuit: true };
  },
});
