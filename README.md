# <img src="dev-preview/favicon.svg" alt="" width="32" height="32" /> JSON Resume Editor

A local editor and live HTML preview for [JSON Resume](https://jsonresume.org/),
published as the `@wintermuted/jsonresume-preview` package with the
`jsonresume-preview` command.
The server listens on loopback only. Edits are saved to the JSON file you pass
in, with a diff preview and a conflict check if it changed on disk.

The [project site](https://jsonresume-preview.jnyeholt.io/) has an overview and
the full [usage docs](https://jsonresume-preview.jnyeholt.io/docs/).

## Run it

Use Node.js 24 or later and npm:

```sh
npx --package github:wintermuted/jsonresume-preview jsonresume-preview ./resume.json
```

Or clone the repository, run `npm ci`, and try the fictional example with
`node cli.mjs example.json`. Open the URL printed in the terminal. The home page
introduces the editor and links to **Dashboard** (`/dashboard`), **Edit data**
(`/edit`) and **Docs** (`/docs`), which are also in the bar at the top of every
page. Stop the server with Ctrl+C.

Use the footer's Theme menu to switch the app between automatic, light and
dark appearance. This is separate from the resume preview's theme.

The editor shows the sections already in your resume. To add another section
from the [JSON Resume schema](https://jsonresume.org/schema), such as Education,
Skills or Projects, select it under **Add a section** at the top of the form. It's
added in the schema's order with the schema's fields. Fields you leave empty
aren't saved, so an added section you don't fill in isn't written to the file.

Select **Preview** (the eye icon) to show the rendered resume next to the form,
or **JSON** (the braces icon) to see what Save will write. The other icons are
**Discard changes** and **Save**; hover over any icon for its name. The preview updates as
you type, before you save, and keeps its scroll position. Pick a theme from the
**Theme** list in the pane to switch the preview and the dashboard's HTML to it.
Saving writes only the JSON file; the theme isn't saved anywhere.

The Pico, Even and Wintermuted themes are bundled. Any other `jsonresume-theme-*`
package installed next to your resume, in its folder or a parent folder's
`node_modules`, is listed too. Start with a theme other than Pico with
`--theme`:

```sh
npx --package github:wintermuted/jsonresume-preview jsonresume-preview --theme wintermuted ./resume.json
```

On wide screens, the editor and the open panes span the full window. On screens
at least 1440 px wide, the JSON and Preview panes can be open side by side next
to the form; on narrower screens, opening one closes the other. Drag the grip on
the divider in front of a pane to resize it, or focus it and use the arrow keys.
Double-click a divider to reset that pane's width. Widths are remembered in this
browser.

Themes are code that runs on your machine. Install only themes you trust. The
preview runs their HTML in a sandboxed frame that can't read or save your files.

## Develop

In the GitHub Copilot app, review and trust `.github/github-app.yml` to enable
the repository scripts. **Install dependencies** runs when a session is created.
In an existing session, run it manually if dependencies are missing. **Run resume
preview** runs `npm run dev`, which starts Vite with [vite.config.mjs](vite.config.mjs) and opens the
fictional example in the integrated browser; saving edits changes `example.json` in your worktree. It
hot-reloads: style changes in `dev-preview/` apply in place, other editor and dashboard changes reload
the page, and changes to the server's code restart it. The editor waits to reload until you save or
discard unsaved edits. **Run tests** runs the test suite.

The dashboard and the editor are React apps written in TypeScript in `app/` ([ADR 0004](docs/adr/0004-build-the-dashboard-and-editor-with-react.md)),
and the home and docs pages are React components in `app/pages/` that the build renders to static HTML.
`npm run app:build` compiles them into `dist/app/`, and `npm ci` runs that for you. `npm run dev` rebuilds
them as you edit; when running the CLI with `--dev`, run `npm run app:watch` alongside it.

Run `npm test` for the editor and source tests. CI also runs `npm run lint`,
`npm run format:check`, `npm run typecheck` and `npm run build` (a dry-run
`npm pack`); `npm run format` fixes formatting. Development uses the Node line
in `.nvmrc`, and CI also tests the lowest line `engines.node` allows. After
changing dependencies, run `npm run lockfile:normalize` so the lockfile
resolves from the public npm registry. Agent guidance is in
[AGENTS.md](AGENTS.md), and architecture decisions are in
[docs/adr](docs/adr/README.md).

### Project site

The [project site](https://jsonresume-preview.jnyeholt.io/) is in `site/`: a
landing page, the usage docs at `/docs/` and a 404 page, styled with the
Wintermuted UI theme. `npm run site:build` builds it into `dist/site/` and
generates `sitemap.xml`; `npm run site:dev` builds it and serves it with
`wrangler dev` at `http://localhost:8787`, with the same headers and 404
handling as production. Rerun the build to see changes. The site follows
corpo's [search standard](https://github.com/wintermuted/corpo/blob/main/search/STANDARD.md),
and `scripts/build-site.test.mjs` checks each page's title, description,
canonical URL and social tags.

CI builds the site on every run. After CI passes on `main`, `cloudflare-deploy.yml`
deploys it to a Cloudflare Worker, and each pull request gets a preview on
`workers.dev`, as [ADR 0003](docs/adr/0003-host-the-project-site-on-a-cloudflare-worker.md)
describes. The app and the site share some content, written as React components
in `app/pages/` and rendered to `dist/app/html/NAME.html` by the app build
([ADR 0005](docs/adr/0005-prerender-the-home-and-docs-pages-with-react.md)); a
page includes one with `<!-- include NAME -->`, so run `npm run app:build`
before `npm run site:build`. The usage docs live in `DocsContent.tsx`, styled by
`dev-preview/docs.css`, the feature list on the home and landing pages lives in
`Features.tsx`, styled with the rest of the product introduction by
`dev-preview/product.css`, and the footer lives in `Footer.tsx`. Edit them there. The docs repeat parts
of this README, so update both when the CLI or `startPreview` changes. The landing page's screenshots in `site/images/`
are of the editor with the Wintermuted theme, taken at 1440×810 and 1200×630.
The [Theme Stack SVG](dev-preview/favicon.svg) is shared by the local app and
the site. If it changes, regenerate the site's 180×180 `apple-touch-icon.png`
and refresh both editor screenshots.

### Use a development checkout elsewhere

To use a development checkout
from another repo, run `npm link --no-save <path-to-jsonresume-preview>` from
the consumer after installing this checkout's dependencies. Use `npm ci` in
the consumer to discard the link and restore the locked dependency.

The package also exports `startPreview` for integrations such as
[wintermuted/cv](https://github.com/wintermuted/cv). Its existing two-output
dashboard uses a caller-provided renderer and watches the caller's resume
sources. The standalone CLI needs only a JSON Resume file and does not
require PDF or Word tooling.

For long-form HTML previews, the CLI writes `resume-long.html` and serves it at
`/resume-long.html`. Custom `renderOutput` integrations should write that same
filename into the supplied output directory. If a render generation contains
`long-form.html` but not `resume-long.html`, `startPreview` serves it at
`/resume-long.html` and logs a deprecation warning once per server run.
`/long-form.html` still returns 404. Short-form HTML and PDF and Word downloads
keep their existing filenames.

`startPreview` takes three optional settings for the editor's Preview pane:

- `renderPreview({ documents, theme })` returns HTML for unsaved edits.
  `documents` maps each document id, such as `resume`, to its data. Without
  it, the pane shows the last build of the saved files and reloads after each
  rebuild.
- `themes` is a list of `{ id, label }` to offer in the pane, and `theme` is the
  id to start with. Switching themes rebuilds the output, and `renderOutput`
  receives the active `theme`. The picker is hidden when there are fewer than
  two themes.
