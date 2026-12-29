import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const prefix = "jsonresume-theme-";

/** Returns the package name for a theme given as `even`, `jsonresume-theme-even` or `@scope/jsonresume-theme-x`. */
export function themePackageName(name) {
  return name.includes("/") || name.startsWith(prefix) ? name : `${prefix}${name}`;
}

/** Returns a readable label for a theme package, such as `Even` for `jsonresume-theme-even`. */
export function themeLabel(name) {
  const [scope, base] = name.startsWith("@") ? name.split("/") : [undefined, name];
  const short = base.startsWith(prefix) ? base.slice(prefix.length) : base;
  const label = short.charAt(0).toUpperCase() + short.slice(1);
  return scope ? `${label} (${scope})` : label;
}

async function list(directory) {
  try {
    return await readdir(directory, { withFileTypes: true });
  } catch {
    return [];
  }
}

function ancestors(directory) {
  const found = [];
  for (let current = path.resolve(directory); ; current = path.dirname(current)) {
    found.push(current);
    if (path.dirname(current) === current) return found;
  }
}

/**
 * Finds installed JSON Resume theme packages in the `node_modules` folders of each directory and its
 * ancestors. Earlier directories win when a theme is installed in more than one place.
 */
export async function findThemes(directories) {
  const themes = new Map();
  for (const start of directories) {
    for (const directory of ancestors(start)) {
      const modules = path.join(directory, "node_modules");
      for (const entry of await list(modules)) {
        if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
        const names = entry.name.startsWith("@")
          ? (await list(path.join(modules, entry.name)))
              .filter((child) => child.name.startsWith(prefix))
              .map((child) => `${entry.name}/${child.name}`)
          : entry.name.startsWith(prefix)
            ? [entry.name]
            : [];
        for (const id of names) {
          if (!themes.has(id)) themes.set(id, { id, label: themeLabel(id), from: directory });
        }
      }
    }
  }
  return [...themes.values()].sort((a, b) => a.label.localeCompare(b.label));
}

// Picks the ESM entry from a package.json "exports" value, following nested conditions.
function importTarget(value) {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  if (Object.hasOwn(value, ".")) return importTarget(value["."]);
  for (const condition of ["import", "node", "default"]) {
    const target = importTarget(value[condition]);
    if (target) return target;
  }
  return undefined;
}

async function entryPoint(theme) {
  const directory = path.join(theme.from, "node_modules", theme.id);
  const manifest = JSON.parse(await readFile(path.join(directory, "package.json"), "utf8"));
  const entry =
    manifest.exports === undefined ? (manifest.main ?? "index.js") : importTarget(manifest.exports);
  if (entry) return path.join(directory, entry);
  return createRequire(path.join(theme.from, "package.json")).resolve(theme.id);
}

const loaded = new Map();

/**
 * Loads a theme found by {@link findThemes} and returns its `render(resume)` function.
 * @throws {Error} If the package does not export a `render` function.
 */
export function loadTheme(theme) {
  if (!loaded.has(theme.id)) {
    const loading = entryPoint(theme)
      .then((file) => import(pathToFileURL(file).href))
      .then((module) => {
        const render = module.render ?? module.default?.render;
        if (typeof render !== "function")
          throw new Error(`${theme.id} does not export a render function.`);
        return render;
      });
    loaded.set(theme.id, loading);
    loading.catch(() => loaded.delete(theme.id));
  }
  return loaded.get(theme.id);
}
