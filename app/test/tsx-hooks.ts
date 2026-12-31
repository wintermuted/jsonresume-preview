// Node can strip types from .ts files, but not compile JSX. Tests that render components import
// .tsx files, so this hook compiles them with the same transform Vite uses for the app build.
import { readFile } from "node:fs/promises";
import type { LoadHook } from "node:module";
import { fileURLToPath } from "node:url";
import { transformWithOxc } from "vite";

export const load: LoadHook = async (url, context, nextLoad) => {
  if (!url.startsWith("file:") || !url.endsWith(".tsx")) return nextLoad(url, context);
  const filename = fileURLToPath(url);
  const { code } = await transformWithOxc(await readFile(filename, "utf8"), filename, {
    lang: "tsx",
    jsx: { runtime: "automatic" },
  });
  return { format: "module", source: code, shortCircuit: true };
};
