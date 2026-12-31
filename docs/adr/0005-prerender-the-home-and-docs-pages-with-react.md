# 0005: Prerender the home and docs pages with React

- Status: Accepted
- Date: 2026-12-31
- Supersedes: None
- Superseded by: None

## Context

[ADR 0004](0004-build-the-dashboard-and-editor-with-react.md) moved the dashboard and the editor
to React and kept the home and docs pages as static HTML, because the project site
([ADR 0003](0003-host-the-project-site-on-a-cloudflare-worker.md)) includes their shared fragments
(the usage docs, the feature list and the footer) and search engines need that HTML. It rejected
migrating every page because the fragments would have to be rendered by React or duplicated.

The owner asked to finish the move, so all of the app's UI is written as React components. The
pages have no interactivity, and the site still needs plain HTML.

## Decision

We will write the home and docs pages and the shared fragments as React components, and render
them to static HTML when the app is built. No React runs in the browser for these pages.

- The components are in `app/pages/`: `HomePage.tsx`, `DocsPage.tsx`, the shared `AppDocument.tsx`
  shell and nav, and the fragments `DocsContent.tsx`, `Features.tsx` and `Footer.tsx`.
- `app/pages/prerender.ts` renders them with `renderToStaticMarkup` into `dist/app/html/`: the full
  pages `home.html` and `docs.html`, and the fragments `docs-content.html`, `features.html` and
  `footer.html`. The Vite build runs it in a Node child process after each build, with
  `app/node/register-tsx.ts` preloaded to compile TSX, and `npm run dev` reruns it when a page
  component changes.
- The server serves `/` and `/docs` from `dist/app/html/`, and fills `<!-- include NAME -->` in the
  remaining HTML shells from there. The site build reads the same fragments, so the app and the
  site still share one source.
- The pages' small browser script (live reload in development) is a Vite entry, `pages.js`, in
  `dist/app/`. `ui-theme.js` stays in `dev-preview/` and is still served as-is.
- This replaces ADR 0004's "The home and docs pages stay static HTML" for the source; the pages the
  browser and search engines receive are still static HTML.

## Alternatives considered

- Keep the HTML fragments and pages as they are. That leaves two ways to write the app's UI.
- Hydrate the pages with React in the browser. It would ship React to pages with nothing to
  update, and the site's HTML would still have to be rendered at build time.
- Render the fragments when the server or site build starts, importing TSX directly. Node can't
  import TSX without a loader, and the package must run without its dev dependencies, so the
  output has to be built ahead of time like the rest of `dist/app/`.

## Consequences

- `npm run site:build` needs the app built first. `npm ci` builds it; after changing
  `app/pages/`, run `npm run app:build`. The site build fails with that instruction if a fragment
  is missing.
- The sitemap's `lastmod` for pages that include fragments comes from the component files in
  `app/pages/`.
- Edits to the docs, the feature list or the footer happen in TSX, where JSX whitespace rules
  apply between inline elements.
- The package publishes `dist/app/html/` as part of `dist/app/`, and no longer publishes the HTML
  fragments or `pages.js` in `dev-preview/`.
