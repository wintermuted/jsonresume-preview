// Renders the static pages and the fragments the project site shares into `dist/app/html/`, as
// plain HTML. The pages have no React code in the browser. The app build runs this after each
// build, with app/node/register-tsx.ts preloaded so Node can import the components.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DocsContent } from "./DocsContent.tsx";
import { DocsPage } from "./DocsPage.tsx";
import { Features } from "./Features.tsx";
import { Footer } from "./Footer.tsx";
import { HomePage } from "./HomePage.tsx";

/** Pages the server serves, and fragments that it and the site build include by name. */
export const outputs: Record<string, { component: FunctionComponent; page?: boolean }> = {
  "home.html": { component: HomePage, page: true },
  "docs.html": { component: DocsPage, page: true },
  "footer.html": { component: Footer },
  "features.html": { component: Features },
  "docs-content.html": { component: DocsContent },
};

export function render(name: string): string {
  const { component, page } = outputs[name];
  const markup = renderToStaticMarkup(createElement(component));
  if (!page) return `${markup}\n`;
  // React adds a preload for each image in a whole document; the pages' only image is the icon,
  // which needs no preload.
  return `<!doctype html>\n${markup.replace(/<link rel="preload" as="image"[^>]*\/>/g, "")}\n`;
}

const outDir = process.argv[2];
if (outDir) {
  await mkdir(outDir, { recursive: true });
  for (const name of Object.keys(outputs)) await writeFile(path.join(outDir, name), render(name));
}
