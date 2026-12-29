# Repository guidance

- This is a published npm package (`@wintermuted/jsonresume-preview`): a CLI and a `startPreview`
  export that serve a local JSON Resume editor and preview with Vite. Keep the public surface in
  `cli.mjs` and `server.mjs` stable, and keep the package's `files` list in step with what it needs
  at runtime.
- The code is plain ES modules. `dev-preview/*.mjs` runs in Node; `dev-preview/dashboard.js` and
  `dev-preview/editor.js` run in the browser and are served as-is, with no bundling step.
- The preview server listens on loopback only, and the documents API accepts only same-origin
  loopback JSON writes. Don't widen either without an ADR.
- The editor's Preview pane shows theme HTML in an `iframe` sandbox without `allow-same-origin`,
  so theme scripts can't reach the documents API. Keep it that way; see ADR 0002.
- Tests use `node:test` and live next to the code as `*.test.mjs`.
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
