// The local home and docs pages: follows the system's color scheme, reloads in dev mode, and on
// the home page shows the resume files and the render status.
import { liveReload } from "/__resume-preview/live-reload.mjs";

const theme = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  document.documentElement.dataset.theme = theme.matches ? "dark" : "default";
}
theme.addEventListener("change", applyTheme);
applyTheme();

const byId = (id) => document.getElementById(id);
const labels = {
  queued: "Queued",
  html: "Rendering HTML",
  downloads: "Generating downloads",
  ready: "Up to date",
  failed: "Render failed",
};
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function element(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children.filter((child) => child !== undefined && child !== ""));
  return node;
}

function fileItem(source) {
  return element(
    "li",
    {},
    element("span", { className: "home-file-name", textContent: source.name }),
    source.path !== source.name
      ? element("code", { className: "home-file-meta", textContent: source.path })
      : undefined,
    source.modified
      ? element("span", {
          className: "home-file-meta",
          textContent: `Saved ${dateFormat.format(new Date(source.modified))}`,
        })
      : undefined,
    source.error
      ? element("span", { className: "home-file-error", textContent: source.error })
      : undefined,
  );
}

let renderedSources;
function update({ phase, html, sources = [] }) {
  const badge = byId("build-status");
  badge.textContent = labels[phase];
  badge.dataset.phase = phase;
  byId("rendered-link").hidden = html === "unavailable";
  const serialized = JSON.stringify(sources);
  if (serialized === renderedSources) return;
  renderedSources = serialized;
  byId("home-files").replaceChildren(...sources.map(fileItem));
}

const events = new EventSource("/__resume-preview/events");
liveReload(events);
if (byId("home-files")) {
  const connection = byId("connection-status");
  events.addEventListener("open", () => {
    connection.textContent = "";
  });
  events.addEventListener("error", () => {
    connection.textContent = "Status connection lost. Reconnecting to the preview server...";
  });
  events.addEventListener("message", (event) => update(JSON.parse(event.data)));
}
