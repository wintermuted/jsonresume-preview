# 0002: Render with installed themes in a sandboxed live preview

- Status: Accepted
- Date: 2026-12-29
- Supersedes: None
- Superseded by: None

## Context

The editor showed the JSON that Save would write, but not the resume itself. To see the rendered
resume, people saved and switched to the dashboard, which rendered with the one bundled theme,
Pico. The owner asked for a live preview next to the editor, with themes switchable on demand.

JSON Resume themes are npm packages named `jsonresume-theme-*` that export `render(resume)`, and
they return a full HTML page. Some include their own scripts: the Even theme uses one to show job
durations. Rendering unsaved edits means the browser has to send data the user hasn't saved to the
server, and the server has to run theme code on it. The editor page can read and save the user's
files through the documents API, which accepts only same-origin loopback requests.

## Decision

We will render the preview on the server, with installed theme packages, and show it in a
sandboxed frame in the editor.

- The CLI bundles Pico, Even and Wintermuted, and offers every `jsonresume-theme-*` package installed in a
  `node_modules` folder next to the resume or one of its parent folders, or next to this package.
  A theme installed next to the resume wins over one with the same name next to this package.
  Themes load through their ESM entry point.
- `startPreview` accepts an optional `renderPreview` callback and a list of `themes`. The editor
  sends unsaved data to a `POST` endpoint under the documents API's prefix, and switches the
  active theme with a `PUT`. Both use the documents API's same-origin loopback check and body
  size limit. The active theme is server state for the session: switching it rebuilds the
  dashboard output and is broadcast to every open editor. It isn't written to disk.
- The editor shows the HTML in an `iframe` with `srcdoc` and
  `sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"`, never
  `allow-same-origin`. Theme scripts run in an opaque origin, so they can't call the documents
  API or read the editor page. The editor injects a small script that reports and restores the
  scroll position through `postMessage`, and a `<base target="_blank">` so links open in a new tab.
  Because sandboxed frames can't use Web Storage, the same script gives themes an in-memory
  `localStorage` and `sessionStorage`. The editor keeps their string values in memory, up to 64 KB,
  so theme settings survive re-renders, and never writes them to its own storage or to disk.
- Integrations that don't pass `renderPreview`, such as wintermuted/cv today, show the last build
  of the saved files in the same pane, reloaded after each rebuild.

## Alternatives considered

- Render in the browser. Theme packages are published for Node and would have to be bundled for
  the browser, which this package deliberately avoids.
- Sandbox without `allow-scripts`, so the editor could read the frame's scroll position directly
  with `allow-same-origin`. Themes that rely on scripts, such as Even, would render incompletely.
- Keep the theme choice in the browser only. The dashboard's HTML would then use a different theme
  from the preview.
- Bundle more themes instead of discovering installed ones. Every theme would add dependencies to
  the package, and people couldn't use their own.

## Consequences

- The CLI now runs code from theme packages the user installed near their resume. The README tells
  people to install only themes they trust.
- Any change to the preview frame must keep `allow-same-origin` out of its sandbox. Adding it
  alongside `allow-scripts` would let theme scripts reach the documents API.
- Rendering on every pause in typing costs a request and a full render per update. The editor
  waits 300 ms after typing stops and ignores stale responses.
- The Even theme adds its dependencies to the package, including `core-js`, whose install script
  only prints a message and is denied in `allowScripts`.
