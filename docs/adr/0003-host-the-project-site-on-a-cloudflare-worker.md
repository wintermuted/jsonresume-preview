# 0003: Host the project site on a Cloudflare Worker

- Status: Accepted
- Date: 2026-12-29
- Supersedes: None
- Superseded by: None

## Context

The package had no website: its README on GitHub was the only place that explained what it does
and how to use it. The owner asked for a landing page and a usage docs page, hosted on a
Cloudflare Worker like the other wintermuted apps.

corpo's [ADR 0008](https://github.com/wintermuted/corpo/blob/main/docs/adr/0008-host-each-app-on-cloudflare-workers-with-one-shared-deploy-token.md)
hosts each app on its own Worker at `https://<repo>.jnyeholt.io/`, deployed only by GitHub
Actions with one Cloudflare token that every app repository shares and only its default branch
can read. Its [hosting runbook](https://github.com/wintermuted/corpo/blob/main/hosting/README.md)
and [search standard](https://github.com/wintermuted/corpo/blob/main/search/STANDARD.md) say how.
This repository is a library, not an app: the site describes the package and isn't part of it.

## Decision

We will host a static project site at `https://jsonresume-preview.jnyeholt.io/` on a Cloudflare
Worker named `jsonresume-preview`, following corpo ADR 0008, its hosting runbook and its search
standard.

- The site's source is `site/`: a landing page, a usage page at `/docs/`, a 404 page,
  `robots.txt` and `_headers`. `scripts/build-site.mjs` copies it and the Wintermuted UI theme's
  styles to `dist/site/`, fills in the production address and generates `sitemap.xml`. The site
  has no framework and no client-side code beyond following the system's color scheme.
- `site/` isn't in the package's `files`, so the published package doesn't change.
- CI's `site` job builds the site on every run and uploads it as the `site` artifact.
  `cloudflare-deploy.yml` deploys main's artifact after CI succeeds, with a health check, and
  `cloudflare-preview.yml` and `cloudflare-preview-cleanup.yml` publish and delete each pull
  request's preview on `workers.dev`. Only these three workflows use the `cloudflare`
  environment, and they run only Wrangler, at the version the lockfile pins, on the artifact.
- `wrangler.jsonc` uses `404-page` and has no `main` or `build`. Wrangler is a dev dependency, with
  `workerd`'s install script denied.

## Alternatives considered

- GitHub Pages. corpo is moving every app off `wintermuted.github.io`, which Safe Browsing has
  flagged ([wintermuted/corpo#403](https://github.com/wintermuted/corpo/issues/403)).
- Pages served by the CLI itself. People would see them only after installing and running the
  tool, and search engines never would.
- A static site generator. Two pages don't need one, and it would add a significant dependency.

## Consequences

- The repository joins the app repositories that hold the shared Cloudflare token. Its
  `cloudflare` environment allows only `main` and has the account ID in `CLOUDFLARE_ACCOUNT_ID`.
  The owner saves the token there as corpo's runbook describes. Until then, deploys and previews
  fail at the Wrangler step and nothing is published.
- The repository is public, so the cleanup's `pull_request_target` trigger needs the repository
  Actions policy from the runbook's step 2, which allows that event for
  `cloudflare-preview-cleanup.yml` only. It was added with this decision. If the workflow is
  renamed, update the policy, or every cleanup ends in `startup_failure` and closed pull requests
  keep their previews.
- `npm ci` installs Wrangler and its dependencies in CI and for contributors, though not for people
  who install the package.
- The docs page repeats some of the README. A change to the CLI's behavior or `startPreview`
  should update both.
- The site's title and description aren't in corpo's messaging kit yet. The Product strategy
  Project should add them, or replace them with its own copy.
