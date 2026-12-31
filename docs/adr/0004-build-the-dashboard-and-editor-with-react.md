# 0004: Build the dashboard and editor with React

- Status: Accepted
- Date: 2026-12-31
- Supersedes: None
- Superseded by: None
- Status note: The dashboard and the editor both use React. The home and docs pages are now React
  components prerendered to static HTML; see
  [ADR 0005](0005-prerender-the-home-and-docs-pages-with-react.md).

## Context

The app's interactive pages, `/dashboard` and `/edit`, were plain browser scripts served as-is,
with no build step. They build and update their markup with DOM calls: the editor's script is
about 69 KB of hand-written rendering, state and event wiring. That has become hard to change
safely. The owner asked to move the UI to React, and chose TypeScript (TSX), a build at pack time,
and a migration in stages, starting with the dashboard.

The home and docs pages are static and share fragments with the project site (ADR 0003), which
needs their HTML for search engines.

## Decision

We will write the dashboard and the editor as React components in TypeScript, and compile them
with Vite when the package is built.

- The source is in `app/`, outside the published files. `app/vite.config.mjs` builds each page's
  entry into `dist/app/` as `NAME.js`, and the package publishes `dist/app`. npm's `prepare`
  script runs the build, so `npm ci`, `npm pack` and `npm publish` always include it.
- React, React DOM and the Vite React plugin are dev dependencies. They're bundled into the
  output, so installing the package adds no runtime dependencies.
- The server serves `dist/app/` at `/__resume-preview/app/`, only for known file types and only
  inside that folder. Pages keep their HTML shell, stylesheets, navigation and footer in
  `dev-preview/`, and React renders into an element on the page.
- `npm run dev` rebuilds the app as it changes, and the server reloads open pages after each
  build. `npm run app:watch` does the same for `--dev` runs of the CLI.
- The home and docs pages stay static HTML.
- The editor's Preview pane keeps the sandbox ADR 0002 requires when it moves to React.

## Alternatives considered

- Compile TSX on request through the running Vite server. That needs no build step, but React
  would be pre-bundled in the user's temporary preview root on every start, and the server's
  `fs.allow` would have to include this package's source.
- Keep serving files as-is, with `htm` and an import map instead of JSX. React doesn't publish ESM
  files, so this would mean Preact or vendored builds, and no type checking of templates.
- Migrate every page. The site's shared fragments would have to be rendered by React or
  duplicated, for no gain on pages without interactivity.

## Consequences

- The package needs a build before it runs from a checkout. `npm ci` builds it; after pulling
  changes to `app/`, run `npm run app:build` or `npm run dev`.
- The dashboard bundle is about 226 KB, 71 KB gzipped, and is served from loopback.
- Tests can't fetch the dashboard's markup from the server any more; they check the bundle, and
  the page logic in `app/**/model.ts` has its own `node:test` tests, run with Node's type
  stripping.
- Type checking runs twice: `tsconfig.json` for the Node code and `app/tsconfig.json` for the
  React code.
