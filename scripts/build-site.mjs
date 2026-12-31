// Assembles the project site from site/ into dist/site/, the Worker's assets directory, and
// generates sitemap.xml from its pages (corpo's search standard).
import { execFile } from "node:child_process";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const repo = fileURLToPath(new URL("..", import.meta.url));
const source = path.join(repo, "site");
// Pages share fragments, such as the usage docs, with the local app. Their source is React
// components in app/pages/, which `npm run app:build` (run by `npm ci`) prerenders into
// dist/app/html/; a page includes one with <!-- include NAME -->. Their styles live in dev-preview/.
const fragments = path.join(repo, "dist", "app", "html");
export const fragmentSources = {
  "docs-content": "app/pages/DocsContent.tsx",
  features: "app/pages/Features.tsx",
  footer: "app/pages/Footer.tsx",
};
const sharedStyles = ["docs.css", "product.css", "footer.css"];
const includePattern = /<!-- include ([a-z-]+) -->/g;
export const defaultSiteUrl = "https://jsonresume-preview.jnyeholt.io/";
const themeFiles = ["tokens.css", "base.css", "components/button.css"];
const templated = new Set([".html", ".txt"]);

async function listFiles(directory) {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(directory, path.join(entry.parentPath, entry.name)))
    .map((file) => file.split(path.sep).join("/"))
    .toSorted();
}

/** The address Cloudflare serves a page at with `html_handling: "auto-trailing-slash"`. */
export function pagePath(file) {
  if (file === "index.html") return "/";
  if (file.endsWith("/index.html")) return `/${file.slice(0, -"index.html".length)}`;
  return `/${file.slice(0, -".html".length)}`;
}

export function isIndexable(html) {
  return !/<meta\s+name="robots"\s+content="[^"]*noindex/i.test(html);
}

/** When the page last really changed: the newest commit to its source files, if Git knows. */
async function lastModified(files) {
  try {
    const { stdout } = await promisify(execFile)(
      "git",
      ["log", "-1", "--format=%cI", "--", ...files],
      {
        cwd: repo,
      },
    );
    return stdout.trim() || undefined;
  } catch {
    return undefined;
  }
}

const escapeXml = (text) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export function sitemap(pages) {
  const urls = pages.map(
    ({ loc, lastmod }) =>
      `  <url>\n    <loc>${escapeXml(loc)}</loc>\n` +
      (lastmod ? `    <lastmod>${lastmod}</lastmod>\n` : "") +
      "  </url>\n",
  );
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.join("") +
    "</urlset>\n"
  );
}

/**
 * Builds the site into `outDir` for the production address `siteUrl`, and returns the pages it
 * listed in the sitemap.
 */
export async function buildSite({
  outDir = path.join(repo, "dist", "site"),
  siteUrl = defaultSiteUrl,
} = {}) {
  const origin = new URL(siteUrl).origin;
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  await cp(source, outDir, { recursive: true });
  await cp(path.join(repo, "dev-preview", "favicon.svg"), path.join(outDir, "favicon.svg"));
  await cp(path.join(repo, "dev-preview", "ui-theme.js"), path.join(outDir, "theme.js"));

  const require = createRequire(import.meta.url);
  for (const file of themeFiles) {
    await cp(
      require.resolve(`@wintermuted/ui-theme/styles/${file}`),
      path.join(outDir, "theme", path.posix.basename(file)),
    );
  }
  for (const file of sharedStyles) {
    await cp(path.join(repo, "dev-preview", file), path.join(outDir, file));
  }

  const pages = [];
  for (const file of await listFiles(source)) {
    if (!templated.has(path.extname(file))) continue;
    const target = path.join(outDir, file);
    let text = await readFile(target, "utf8");
    const includes = [...text.matchAll(includePattern)].map(([, name]) => name);
    for (const name of includes) {
      if (!Object.hasOwn(fragmentSources, name))
        throw new Error(`site/${file} includes an unknown fragment, ${name}.`);
      let fragment;
      try {
        fragment = await readFile(path.join(fragments, `${name}.html`), "utf8");
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        throw new Error(`dist/app/html/${name}.html is missing; run npm run app:build first.`);
      }
      text = text.replace(`<!-- include ${name} -->`, () => fragment);
    }
    text = text.replaceAll("{{origin}}", origin);
    const leftover = text.match(/\{\{[^}]*\}\}/);
    if (leftover) throw new Error(`site/${file} has an unknown placeholder, ${leftover[0]}.`);
    await writeFile(target, text);
    if (file.endsWith(".html") && isIndexable(text)) {
      const sources = [`site/${file}`, ...includes.map((name) => fragmentSources[name])];
      pages.push({ file, loc: `${origin}${pagePath(file)}`, lastmod: await lastModified(sources) });
    }
  }
  await writeFile(path.join(outDir, "sitemap.xml"), sitemap(pages));
  return { outDir, origin, pages };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { outDir, pages } = await buildSite({ siteUrl: process.env.SITE_URL || defaultSiteUrl });
  console.log(
    `Built the site in ${path.relative(process.cwd(), outDir)} with ${pages.length} pages.`,
  );
}
