import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { buildSite, isIndexable, pagePath, sitemap } from "./build-site.mjs";

const siteUrl = "https://jsonresume-preview.jnyeholt.io/";
let built;
let outDir;
const read = (file) => readFile(path.join(outDir, file), "utf8");
// The fragments the site shares with the local app, as `npm run app:build` prerenders them.
const fragment = (name) =>
  readFile(new URL(`../dist/app/html/${name}.html`, import.meta.url), "utf8");
const attribute = (html, selector) => {
  const [tag, name, value] = selector;
  const match = html.match(new RegExp(`<${tag}\\s[^>]*${name}="${value}"[^>]*>`, "s"));
  return match?.[0]
    .match(/\s(?:content|href)="([^"]*)"/s)?.[1]
    .replace(/\s+/g, " ")
    .trim();
};

before(async () => {
  outDir = await mkdtemp(path.join(tmpdir(), "jsonresume-preview-site-"));
  built = await buildSite({ outDir, siteUrl });
});
after(() => rm(outDir, { recursive: true, force: true }));

test("pagePath matches Cloudflare's auto-trailing-slash addresses", () => {
  assert.equal(pagePath("index.html"), "/");
  assert.equal(pagePath("docs/index.html"), "/docs/");
  assert.equal(pagePath("about.html"), "/about");
});

test("isIndexable reads the robots meta tag", () => {
  assert.equal(isIndexable('<meta name="robots" content="noindex" />'), false);
  assert.equal(isIndexable("<title>Docs</title>"), true);
});

test("sitemap leaves out lastmod when it isn't known", () => {
  assert.doesNotMatch(sitemap([{ loc: "https://example.com/" }]), /lastmod/);
});

test("the sitemap lists the landing and docs pages, and not the 404 page", async () => {
  assert.deepEqual(
    built.pages.map(({ loc }) => loc),
    [`${built.origin}/docs/`, `${built.origin}/`],
  );
  const xml = await read("sitemap.xml");
  for (const { loc } of built.pages) assert.match(xml, new RegExp(`<loc>${loc}</loc>`));
  assert.doesNotMatch(xml, /404/);
});

test("robots.txt lets crawlers in and names the sitemap", async () => {
  assert.equal(
    await read("robots.txt"),
    "User-agent: *\nContent-Signal: search=yes, ai-input=yes\nAllow: /\n\n" +
      `Sitemap: ${built.origin}/sitemap.xml\n`,
  );
});

test("_headers keeps previews out of search results", async () => {
  assert.match(
    await read("_headers"),
    /^https:\/\/:version\.:subdomain\.workers\.dev\/\*\n {2}X-Robots-Tag: noindex$/m,
  );
});

test("the 404 page is noindex and uses root-absolute links", async () => {
  const html = await read("404.html");
  assert.equal(isIndexable(html), false);
  for (const [, url] of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    assert.match(url, /^(\/|https:\/\/|#)/, url);
  }
});

test("the project site ships the app's icon and links to it from every page", async () => {
  const icon = await readFile(new URL("../dev-preview/favicon.svg", import.meta.url), "utf8");
  assert.equal(await read("favicon.svg"), icon);
  for (const file of ["index.html", "docs/index.html", "404.html"]) {
    const html = await read(file);
    assert.equal(attribute(html, ["link", "rel", "icon"]), "/favicon.svg");
    assert.equal(attribute(html, ["link", "rel", "apple-touch-icon"]), "/apple-touch-icon.png");
  }
  const touchIcon = await readFile(path.join(outDir, "apple-touch-icon.png"));
  assert.equal(touchIcon.toString("ascii", 12, 16), "IHDR");
  assert.deepEqual([touchIcon.readUInt32BE(16), touchIcon.readUInt32BE(20)], [180, 180]);
});

test("every site page includes the shared footer and theme control", async () => {
  const footer = await fragment("footer");
  for (const file of ["index.html", "docs/index.html", "404.html"]) {
    const html = await read(file);
    assert.ok(html.includes(footer.trim()), file);
    assert.match(html, /src="\/theme\.js"/);
  }
  assert.equal(
    await read("theme.js"),
    await readFile(new URL("../dev-preview/ui-theme.js", import.meta.url), "utf8"),
  );
});

describe("each indexable page", () => {
  const titles = new Set();
  const descriptions = new Set();
  for (const file of ["index.html", "docs/index.html"]) {
    test(`${file} describes itself in its HTML`, async () => {
      const html = await read(file);
      const page = built.pages.find((candidate) => candidate.file === file);
      assert.ok(page, `${file} is in the sitemap`);
      assert.match(html, /<html lang="en">/);
      const title = html.match(/<title>([^<]*)<\/title>/)[1];
      assert.ok(title.length >= 15 && title.length <= 60, `title length ${title.length}`);
      const description = attribute(html, ["meta", "name", "description"]);
      assert.ok(
        description.length >= 70 && description.length <= 160,
        `description length ${description.length}`,
      );
      assert.ok(!titles.has(title) && !descriptions.has(description), "unique on the site");
      titles.add(title);
      descriptions.add(description);
      assert.equal(attribute(html, ["link", "rel", "canonical"]), page.loc);
      assert.equal(attribute(html, ["meta", "property", "og:url"]), page.loc);
      assert.equal(attribute(html, ["meta", "property", "og:title"]), title);
      assert.equal(attribute(html, ["meta", "property", "og:description"]), description);
      assert.equal(attribute(html, ["meta", "property", "og:type"]), "website");
      assert.equal(attribute(html, ["meta", "property", "og:site_name"]), "JSON Resume Editor");
      assert.equal(
        attribute(html, ["meta", "property", "og:image"]),
        `${built.origin}/images/social.png`,
      );
      assert.equal(attribute(html, ["meta", "property", "og:image:width"]), "1200");
      assert.equal(attribute(html, ["meta", "property", "og:image:height"]), "630");
      assert.ok(attribute(html, ["meta", "property", "og:image:alt"]));
      assert.equal(attribute(html, ["meta", "name", "twitter:card"]), "summary_large_image");
      assert.equal(
        attribute(html, ["meta", "name", "twitter:image"]),
        `${built.origin}/images/social.png`,
      );
      assert.ok(attribute(html, ["meta", "name", "twitter:image:alt"]));
    });
  }
});

test("the docs page includes the usage docs shared with the local app", async () => {
  const html = await read("docs/index.html");
  const shared = await fragment("docs-content");
  assert.ok(html.includes(shared.trim()));
  assert.doesNotMatch(html, /<!-- include /);
  assert.match(await read("styles.css"), /@import "\.\/docs\.css";/);
  assert.ok(await read("docs.css"));
});

test("the landing page includes the feature list shared with the local home page", async () => {
  const html = await read("index.html");
  const shared = await fragment("features");
  assert.ok(html.includes(shared.trim()));
  assert.doesNotMatch(html, /<!-- include /);
  assert.match(await read("styles.css"), /@import "\.\/product\.css";/);
  assert.ok(await read("product.css"));
});

test("the landing page's structured data matches the page", async () => {
  const html = await read("index.html");
  const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  const graph = JSON.parse(json)["@graph"];
  const app = graph.find((node) => node["@type"] === "SoftwareApplication");
  assert.ok(graph.some((node) => node["@type"] === "WebSite" && node.name === app.name));
  assert.equal(app.url, `${built.origin}/`);
  assert.equal(app.description, attribute(html, ["meta", "name", "description"]));
  for (const key of [
    "image",
    "author",
    "publisher",
    "applicationCategory",
    "operatingSystem",
    "offers",
  ]) {
    assert.ok(app[key], key);
  }
});
