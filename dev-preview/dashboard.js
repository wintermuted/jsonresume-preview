import { liveReload } from "/__resume-preview/live-reload.mjs";

const theme = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  document.documentElement.dataset.theme = theme.matches ? "dark" : "default";
}
theme.addEventListener("change", applyTheme);
applyTheme();

const byId = (id) => document.getElementById(id);
const standalone = Object.hasOwn(document.documentElement.dataset, "standalone");
if (standalone) {
  byId("downloads-status").parentElement.hidden = true;
  document.querySelector("header p").textContent =
    "Save your JSON Resume file to refresh the live preview.";
  byId("long-form").querySelector("h3").textContent = "Resume";
  byId("long-form").querySelector("a").setAttribute("aria-label", "Preview resume");
}
const labels = {
  queued: "Queued",
  html: "Rendering HTML",
  downloads: "Generating downloads",
  ready: "Up to date",
  failed: "Render failed",
};

function stageStatus(output, stage, phase, failure) {
  if (output === "current") return "Up to date";
  const suffix = output === "previous" ? " · Last successful output available" : "";
  if (phase === stage) return `Rendering${suffix}`;
  if (failure?.stage === stage) return `Failed${suffix}`;
  if (failure?.stage === "html" && stage === "downloads") return `Waiting for valid HTML${suffix}`;
  return `Queued${suffix}`;
}

function update({ phase, failure, html, downloads }) {
  const buildStatus = byId("build-status");
  buildStatus.textContent = labels[phase];
  buildStatus.dataset.phase = phase;
  byId("html-status").textContent = stageStatus(html, "html", phase, failure);
  byId("downloads-status").textContent = stageStatus(downloads, "downloads", phase, failure);

  const error = byId("render-error");
  if (failure) {
    if (error.hidden) error.open = true;
    byId("error-title").textContent =
      failure.stage === "html" ? "HTML render error" : "PDF or Word export error";
    byId("error-detail").textContent = failure.detail;
  } else {
    byId("error-detail").textContent = "";
  }
  error.hidden = !failure;

  byId("long-form").hidden = html === "unavailable";
  byId("short-form").hidden = standalone || html === "unavailable";
  for (const link of document.querySelectorAll("[data-download]"))
    link.hidden = downloads === "unavailable";
  byId("output-status").textContent =
    html === "unavailable"
      ? "Links appear after the first successful render."
      : standalone
        ? ""
        : downloads === "unavailable"
          ? "HTML is available. Downloads appear after the first successful PDF and Word export."
          : downloads === "previous"
            ? "Downloads are from the last successful export."
            : "";
}

const connectionStatus = byId("connection-status");
const events = new EventSource("/__resume-preview/events");
liveReload(events);
events.addEventListener("open", () => {
  connectionStatus.textContent = "";
});
events.addEventListener("error", () => {
  connectionStatus.textContent = "Status connection lost. Reconnecting to the dev server...";
});
events.addEventListener("message", (event) => {
  const state = JSON.parse(event.data);
  update(state);
  renderSources(state.sources);
});

const outputNames = {
  "long-form": standalone ? "Resume" : "Long-form",
  "short-form": "Short-form",
};
const sizeFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
let renderedSources;

function element(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children.filter((child) => child !== undefined && child !== null && child !== ""));
  return node;
}

function formatSize(bytes) {
  const units = ["bytes", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${sizeFormat.format(value)} ${units[unit]}`;
}

function schemaLabel(schema) {
  return schema ? [schema.name, schema.version].filter(Boolean).join(" ") : "Unknown";
}

function metaRow(label, ...value) {
  return element("div", {}, element("dt", { textContent: label }), element("dd", {}, ...value));
}

function sectionRow(section) {
  const entries =
    section.type === "list" || section.type === "folder"
      ? `${section.count} ${section.type === "folder" ? (section.count === 1 ? "file" : "files") : section.count === 1 ? "entry" : "entries"}`
      : section.type === "object"
        ? "Object"
        : section.type === "string"
          ? "Text"
          : section.type;
  const cell = element("td", { textContent: entries });
  if (section.references) {
    const { resolved, total } = section.references;
    cell.append(
      element("span", {
        className: resolved === total ? "reference-ok" : "reference-missing",
        textContent: ` · ${resolved} of ${total} matched`,
      }),
    );
  }
  return element(
    "tr",
    {},
    element("th", { scope: "row", textContent: section.name }),
    cell,
    element("td", { textContent: section.fields.join(", ") || "-" }),
  );
}

function sourceDetails(source, wasOpen) {
  const schema = schemaLabel(source.schema);
  const badge = element("span", {
    className: "wm-badge",
    textContent: source.error ? "Error" : schema,
  });
  if (source.error) badge.dataset.phase = "failed";
  const schemaValue = source.schema?.url
    ? element("a", {
        href: source.schema.url,
        target: "_blank",
        rel: "noreferrer",
        textContent: schema,
      })
    : schema;
  const meta = element(
    "dl",
    { className: "source-meta" },
    metaRow("Path", element("code", { textContent: source.path })),
    metaRow(
      "Schema",
      schemaValue,
      source.schema?.validator ? ` · validated by ${source.schema.validator}` : "",
    ),
  );
  if (source.modified) {
    meta.append(
      metaRow(
        "Modified",
        new Date(source.modified).toLocaleString(undefined, {
          dateStyle: "medium",
          timeStyle: "short",
        }),
      ),
    );
  }
  if (source.size !== undefined) meta.append(metaRow("Size", formatSize(source.size)));

  const body = element(
    "div",
    { className: "source-body" },
    element("p", { textContent: source.role }),
    source.error
      ? element("p", { className: "source-error", textContent: source.error })
      : undefined,
    meta,
  );
  if (source.sections.length) {
    body.append(
      element(
        "div",
        { className: "table-responsive" },
        element(
          "table",
          {},
          element("caption", {
            textContent: source.schema?.name === "Directory" ? "Folders" : "Top-level sections",
          }),
          element(
            "thead",
            {},
            element(
              "tr",
              {},
              element("th", { scope: "col", textContent: "Name" }),
              element("th", { scope: "col", textContent: "Contents" }),
              element("th", { scope: "col", textContent: "Fields" }),
            ),
          ),
          element("tbody", {}, ...source.sections.map(sectionRow)),
        ),
      ),
    );
  }
  if (source.notes.length) {
    body.append(
      element(
        "ul",
        { className: "source-notes" },
        ...source.notes.map((note) => element("li", { textContent: note })),
      ),
    );
  }

  return element(
    "details",
    { className: "source", id: `source-${source.id}`, open: wasOpen },
    element(
      "summary",
      {},
      element("span", { className: "source-name", textContent: source.name }),
      badge,
      element("span", {
        className: "source-used",
        textContent: `Used by ${source.outputs.map((output) => outputNames[output]).join(" and ")}`,
      }),
    ),
    body,
  );
}

function renderSources(sources = []) {
  const serialized = JSON.stringify(sources);
  if (serialized === renderedSources) return;
  renderedSources = serialized;
  byId("sources-status").textContent = sources.length ? "" : "Reading sources...";

  const list = byId("source-list");
  const open = new Set([...list.querySelectorAll("details[open]")].map((details) => details.id));
  const focused = document.activeElement?.closest?.("#source-list details")?.id;
  list.replaceChildren(
    ...sources.map((source) => sourceDetails(source, open.has(`source-${source.id}`))),
  );
  if (focused) byId(focused)?.querySelector("summary").focus();

  for (const paragraph of document.querySelectorAll(".output-sources")) {
    const used = sources.filter((source) => source.outputs.includes(paragraph.dataset.output));
    const links = used.flatMap((source, index) => [
      index ? ", " : "",
      element("a", { href: `#source-${source.id}`, textContent: source.name }),
    ]);
    paragraph.replaceChildren(...(used.length ? ["Built from ", ...links] : []));
  }
}

document.addEventListener("click", (event) => {
  const link = event.target.closest?.(".output-sources a");
  const target = link && document.querySelector(link.getAttribute("href"));
  if (target) target.open = true;
});
