# JSON Resume Preview

A local editor and live HTML preview for [JSON Resume](https://jsonresume.org/).
The server listens on loopback only. Edits are saved to the JSON file you pass
in, with a diff preview and a conflict check if it changed on disk.

## Run it

Use Node.js 22.12+ (or a newer supported LTS) and npm:

```sh
npx --package github:wintermuted/jsonresume-preview jsonresume-preview ./resume.json
```

Or clone the repository, run `npm ci`, and try the fictional example with
`node cli.mjs example.json`. Open the URL printed in the terminal, then select
**Edit data**. Saving regenerates the HTML using the bundled Pico theme.
Stop the server with Ctrl+C.

## Develop

Run `npm test` for the editor and source tests. To use a development checkout
from another repo, run `npm link --no-save <path-to-jsonresume-preview>` from
the consumer after installing this checkout's dependencies. Use `npm ci` in
the consumer to discard the link and restore the locked dependency.

The package also exports `startPreview` for integrations such as
[wintermuted/cv](https://github.com/wintermuted/cv). Its existing two-output
dashboard uses a caller-provided renderer and watches the caller's resume
sources. The standalone CLI needs only a JSON Resume file and does not
require PDF or Word tooling.
