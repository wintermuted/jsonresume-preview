# Repository guidance

- This is a published npm package (`@wintermuted/jsonresume-preview`): a CLI and a `startPreview`
  export that serve a local JSON Resume editor and preview with Vite. Keep the public surface in
  `cli.mjs` and `server.mjs` stable, and keep the package's `files` list in step with what it needs
  at runtime.
- `dev-preview/*.mjs` runs in Node as plain ES modules. `dev-preview/ui-theme.js` runs in the
  browser and is served as-is, with no bundling step; a new such file must also be added to the
  asset list in `server.mjs`. The app's pages are `/` (home), `/dashboard`, `/edit` and `/docs`.
- The home and docs pages are React components in `app/pages/`, rendered to static HTML in
  `dist/app/html/` by `app/pages/prerender.ts` after each app build; no React runs in the browser
  for them (ADR 0005). A new output goes in the `outputs` map in `prerender.ts`.
- The dashboard and the editor are React in TypeScript (TSX), in `app/` (ADR 0004).
  `npm run app:build` compiles `app/` with Vite into `dist/app/`, which the package
  publishes and the server serves at `/__resume-preview/app/`; `prepare` runs it on `npm ci` and
  before packing. A new page entry goes in `app/vite.config.mjs`. Page HTML shells, CSS, the nav
  and the footer stay in `dev-preview/`. Keep pure page logic in `app/**/model.ts` so
  `node:test` can test it. The editor bundles `dev-preview/json-spans.mjs`, which the server also
  uses, and `dev-preview/resume-schema.mjs`.
- The preview server listens on loopback only, and the documents API accepts only same-origin
  loopback JSON writes. Don't widen either without an ADR.
- The editor's Preview pane shows theme HTML in an `iframe` sandbox without `allow-same-origin`,
  so theme scripts can't reach the documents API. Keep it that way; see ADR 0002.
- Tests use `node:test` and live next to the code as `*.test.mjs`, or `*.test.ts` in `app/`.
  Component tests are `*.test.tsx` in `app/`: they import `app/test/dom.ts` first, which installs
  happy-dom and a fake documents API, then render with Testing Library. `npm test` preloads
  `app/node/register-tsx.ts`, which compiles `.tsx` with rolldown, Vite's bundler.
- CI runs quality checks. No mandatory local Git hooks.
- Keep the `CI` job in `.github/workflows/ci.yml` running on every pull request: no workflow-level
  `paths` filter, and every other job listed in its `needs`. It's the default branch's required
  check.
- Pin Node only in `.nvmrc`, as a major line such as `26`. Workflows read it with
  `node-version-file: .nvmrc`. As a library, `engines.node` starts at the lowest maintained LTS
  line, the `lowest-node` CI job tests that line, and the `@types/node` major matches it.
- Keep `strict-allow-scripts=true` in `.npmrc`. When a dependency's install script fails `npm ci`,
  record a decision in `allowScripts`: `npm install-scripts approve --no-allow-scripts-pin <name>`
  for a build tool, or `npm install-scripts deny <name>`. Never approve with `--all`.
- After any `npm install` or dependency change, run `npm run lockfile:normalize` before committing.
  A private registry mirror can write its own URLs into the lockfile, and CI rejects lockfiles that
  resolve from other registries.
- The project site's source is `site/`, built by `scripts/build-site.mjs` into `dist/site/` and
  deployed to a Cloudflare Worker (ADR 0003). It isn't part of the npm package. Content the app
  and the site share lives once as components in `app/pages/`, prerendered to
  `dist/app/html/NAME.html`, and a page includes it with `<!-- include NAME -->`: the usage docs
  in `DocsContent.tsx` (styled by `dev-preview/docs.css`), the feature list in `Features.tsx`
  (styled by `product.css`), and the footer in `Footer.tsx` (styled by `footer.css`). The site
  build reads them from `dist/app/html/`, so build the app first. The shared appearance control
  is `dev-preview/ui-theme.js`; the site build copies
  it as `theme.js`. The docs repeat parts of the README:
  when the CLI's options or behavior or `startPreview` change, update both. The product's name is
  JSON Resume Editor; the package and command stay `jsonresume-preview`. Only
  `cloudflare-deploy.yml` and the two
  `cloudflare-preview*.yml` workflows may use the `cloudflare` environment, and they run only
  Wrangler on CI's site artifact, never `npm ci` or the repository's code.

<!-- Begin search instruction snippet -->

## Search engines

This repo's site follows the wintermuted search standard, described in `search/STANDARD.md` in wintermuted/corpo.

- When you add, rename or remove a page, decide whether search engines may index it. Landing, feature and help pages and the accessibility statement are indexable. Views of a person's own data, share links that carry state, the not-found view and Storybook aren't.
- Give every indexable page, in the HTML the server sends, its own title (15–60 characters) and description (70–160), a `rel=canonical` equal to its sitemap URL, Open Graph and X card tags with an absolute 1200×630 image and alt text, and `<html lang>`. Don't leave any of these to a script.
- Mark every other page `<meta name="robots" content="noindex">`, or give it the canonical URL of the clean page. Don't use `Disallow` in `robots.txt` to keep a page out of search results.
- The build generates `sitemap.xml` from the site's pages. Don't edit it by hand, and don't use the build date as `lastmod`.
- Take the site's title and description from the messaging kit, `docs/product/messaging.md` in wintermuted/corpo. If you change one here, change the kit too. Don't add ratings, reviews, user counts or download counts to the structured data.
- Keep `robots.txt`'s `Content-Signal` line as the standard gives it, and don't block a crawler, unless the owner changes the policy.
- Keep the `workers.dev` rule in `_headers`, which keeps previews out of search results.

<!-- End search instruction snippet -->

<!-- Begin ADR instruction snippet -->

## Architecture Decision Records

This repository records significant architecture decisions as ADRs in `docs/adr/`, following the [wintermuted ADR standard](https://github.com/wintermuted/corpo/blob/main/adr/STANDARD.md).

- Before making an architectural change, read `docs/adr/README.md` and the relevant ADRs. Follow decisions with status `Accepted`. If a change would contradict an accepted ADR, say so and propose a superseding ADR instead of silently diverging.
- Propose a new ADR, in the same pull request as the change, when the change:
  - introduces a new runtime, infrastructure or hosting choice;
  - changes the data ownership or persistence model;
  - changes authentication, authorization or trust boundaries;
  - changes package or module boundaries;
  - adopts or removes a significant dependency or framework;
  - is otherwise expensive to reverse.
- Routine refactors, bug fixes, dependency version bumps and per-feature plans do not need an ADR.
- To write an ADR, copy `docs/adr/template.md` if this repository has one, otherwise the [corpo ADR template](https://github.com/wintermuted/corpo/blob/main/adr/template.md), to `docs/adr/NNNN-kebab-case-title.md` using the next unused four-digit number, and add it to the index in `docs/adr/README.md`. Set `Status: Proposed` unless the repository owner has already made the decision, in which case use `Accepted`. Proposed ADRs are not in force.
- Use the four statuses only (`Proposed`, `Accepted`, `Superseded`, `Deprecated`); put extra detail such as partial implementation in an optional `Status note:` bullet. `Status note` and repository-specific metadata bullets may be updated on accepted ADRs without changing `Date`.
- Link to ADR files or headings, not line anchors such as `#L13`.
- Do not rewrite accepted ADRs. To change direction, add a new ADR that supersedes the old one, and update the old ADR's `Status`, `Date` and `Superseded by` metadata and the index.
- Exception: when conforming existing ADRs to the standard during adoption, you may change their location, file name, title format, metadata and section order, but never the decision text, and keep their original `Date`. See [Conforming existing ADRs](https://github.com/wintermuted/corpo/blob/main/adr/STANDARD.md#conforming-existing-adrs).

<!-- End ADR instruction snippet -->
