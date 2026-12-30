import { indexJson } from "/__resume-preview/json-spans.mjs";
import { liveReload } from "/__resume-preview/live-reload.mjs";
import {
  insertInOrder,
  resumeItems,
  resumeSections,
  sectionIcon,
} from "/__resume-preview/resume-schema.mjs";

/** @type {{ retry(): void } | undefined} */
let liveUpdates;

const theme = matchMedia("(prefers-color-scheme: dark)");
const applyTheme = () => {
  document.documentElement.dataset.theme = theme.matches ? "dark" : "default";
};
theme.addEventListener("change", applyTheme);
applyTheme();

const files = { resume: "resume.json", profile: "general.json" };
const standalone = Object.hasOwn(document.documentElement.dataset, "standalone");
if (standalone) {
  delete files.profile;
  document.getElementById("tab-profile").remove();
}
const api = (id) => `/__resume-preview/api/documents/${id}`;
const docs = new Map();
const expanded = new WeakSet();
const templated = new WeakMap();
const byId = (id) => document.getElementById(id);
const form = byId("editor-form");
const nav = byId("section-nav");
new ResizeObserver(([entry]) => {
  document.documentElement.style.setProperty("--bar-height", `${entry.target.offsetHeight}px`);
}).observe(document.querySelector(".editor-bar"));
let active =
  !standalone && new URLSearchParams(location.search).get("file") === "profile"
    ? "profile"
    : "resume";
let saving = false;
let idCounter = 0;
const changesStorageKey = "resume-editor-changes";
const changesPane = byId("changes-pane");
const changesBody = byId("changes-body");
const toggleChanges = byId("toggle-changes");
const previewPane = byId("preview-pane");
const togglePreview = byId("toggle-preview");
let changesOpen = false;
let previewOpen = false;
// The side pane shows either the JSON ("open", kept from before the preview existed) or the preview.
let storedPane = "closed";
try {
  storedPane = localStorage.getItem(changesStorageKey) ?? "closed";
} catch {
  // Storage can be unavailable; the pane then simply starts closed.
}
let changesTimer;
let changesRevision = 0;
let changesStale = false;
const viewStorageKey = "resume-editor-json-view";
let changesView = "full";
try {
  if (localStorage.getItem(viewStorageKey) === "changes") changesView = "changes";
} catch {
  // Falls back to the full file.
}
// Form elements that stand for a value in the JSON, so focus and hover can be followed in the JSON pane.
const anchors = new WeakMap();
let follow = null;
let shown = null;
let highlighted = [];
let hover = null;
let hoverAnchor = null;
let hoverRows = [];
const labels = { follow: "", hover: "" };
let navLinks = new Map();
let building = false;
const collapsedStorageKey = "resume-editor-collapsed";
const collapsedSections = Object.fromEntries(Object.keys(files).map((id) => [id, new Set()]));
try {
  const saved = JSON.parse(localStorage.getItem(collapsedStorageKey));
  for (const id of Object.keys(files)) {
    if (Array.isArray(saved?.[id])) collapsedSections[id] = new Set(saved[id].map(String));
  }
} catch {
  // Sections then simply start expanded.
}
const sectionIdFor = (key) => `section-${String(key).replace(/[^\w-]/g, "")}`;
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value) => (typeof value === "string" && value.trim() ? value.trim() : undefined);
const nextId = (prefix) => `${prefix}-${++idCounter}`;
const capitalize = (value) => value.charAt(0).toUpperCase() + value.slice(1);

function element(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children.filter((child) => child !== undefined && child !== null && child !== ""));
  return node;
}

function icon(name) {
  const paths = { up: "M6 15l6-6 6 6", down: "M6 9l6 6 6-6", remove: "M6 6l12 12M18 6L6 18" };
  return svgIcon([paths[name]]);
}

function svgIcon(paths, className) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  if (className) svg.setAttribute("class", className);
  for (const d of paths) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

// The schema's sections have their own icons, on the resume only.
const sectionIconFor = (key) =>
  svgIcon(active === "resume" ? sectionIcon(key) : sectionIcon(""), "section-icon");

function announce(message) {
  const announcer = byId("announcer");
  announcer.textContent = "";
  requestAnimationFrame(() => {
    announcer.textContent = message;
  });
}

function setStatus(message, tone) {
  const status = byId("save-status");
  status.textContent = message;
  status.dataset.tone = tone ?? "";
}

const acronyms = { url: "URL", id: "ID" };
function humanize(key) {
  if (typeof key !== "string" || /^[_$]/.test(key)) return String(key);
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[\s_-]+/)
    .map((word) => word.toLowerCase());
  return words.map((word, index) => acronyms[word] ?? (index ? word : capitalize(word))).join(" ");
}

const singulars = {
  work: "role",
  education: "education entry",
  skills: "skill group",
  projects: "project",
  volunteer: "volunteer role",
  languages: "language",
  interests: "interest",
  highlights: "highlight",
  keywords: "keyword",
  profiles: "profile",
  roles: "role",
  images: "image",
  diagrams: "diagram",
  limitations: "limitation",
  hiddenSections: "hidden section",
  awards: "award",
  courses: "course",
  _aliases: "alias",
  references: "reference",
  publications: "publication",
  certificates: "certificate",
};
function singular(key) {
  if (singulars[key]) return singulars[key];
  return typeof key === "string" && key.endsWith("s")
    ? humanize(key.slice(0, -1)).toLowerCase()
    : "item";
}

const longKeys = new Set([
  "summary",
  "description",
  "text",
  "definition",
  "_shortSummary",
  "basis",
  "caption",
]);
const longListKeys = new Set(["highlights", "limitations"]);

function isLong(key, value, override) {
  if (override !== undefined) return override;
  return (
    typeof value === "string" && (longKeys.has(key) || value.length > 80 || value.includes("\n"))
  );
}

// Fields reflect the file as-is: warnings explain problems without blocking a save.
function fieldProblems(key, value) {
  const problems = [];
  if (typeof value !== "string") return problems;
  if (String(key).endsWith("Date") && value && !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(value)) {
    problems.push("Use YYYY, YYYY-MM or YYYY-MM-DD.");
  }
  // oxlint-disable-next-line no-control-regex -- the range deliberately spans every ASCII character.
  const nonAscii = [...new Set(value.match(/[^\x00-\x7e]/g) ?? [])];
  if (nonAscii.length)
    problems.push(
      `Contains non-ASCII characters (${nonAscii.join(" ")}); resume text should be ASCII.`,
    );
  return problems;
}

function renderField(parent, key, context = {}) {
  const value = parent[key];
  const id = nextId("field");
  const long =
    typeof value === "string" || value === null ? isLong(key, value ?? "", context.long) : false;
  const wrap = element("div", {
    className: `field${long ? " field-wide" : ""}${typeof value === "boolean" ? " field-check" : ""}`,
  });
  const label = element("label", { htmlFor: id, textContent: context.label ?? humanize(key) });
  if (context.hideLabel) label.className = "visually-hidden";

  let control;
  if (typeof value === "boolean")
    control = element("input", { type: "checkbox", id, checked: value });
  else if (typeof value === "number")
    control = element("input", { type: "number", id, step: "any", value: String(value) });
  else if (long) control = element("textarea", { id, value: value ?? "", rows: 2 });
  else control = element("input", { type: "text", id, value: value ?? "" });
  if (key === "definition") control.classList.add("code");
  if (typeof key === "string" && key.endsWith("Date")) control.placeholder = "YYYY-MM-DD";
  if (/^(url|website|src|\$schema|id|email)$/.test(key)) control.spellcheck = false;
  anchors.set(control, { parent, key });
  anchors.set(wrap, { parent, key });

  const message = element("p", { className: "field-message", id: `${id}-message`, hidden: true });
  const show = (problems, blocking) => {
    message.hidden = !problems.length;
    message.textContent = problems.join(" ");
    message.classList.toggle("is-error", blocking);
    control.toggleAttribute("aria-invalid", blocking);
    if (blocking) control.setAttribute("aria-invalid", "true");
    if (problems.length) control.setAttribute("aria-describedby", message.id);
    else control.removeAttribute("aria-describedby");
  };
  show(fieldProblems(key, value), false);

  control.addEventListener(typeof value === "boolean" ? "change" : "input", () => {
    if (typeof value === "boolean") parent[key] = control.checked;
    else if (typeof value === "number") {
      if (control.value.trim() === "" || !Number.isFinite(control.valueAsNumber)) {
        show(["Enter a number."], true);
        return;
      }
      parent[key] = control.valueAsNumber;
    } else parent[key] = control.value;
    show(fieldProblems(key, parent[key]), false);
    markDirty();
    context.onChange?.();
  });
  wrap.append(label, control, message);
  return wrap;
}

function renderObjectFields(object, context = {}) {
  const fields = element("div", { className: "fields" });
  for (const [key, value] of Object.entries(object)) {
    if (Array.isArray(value)) {
      const labelId = nextId("group");
      const group = element(
        "div",
        { className: "group field-wide", role: "group" },
        element("p", { className: "group-label", id: labelId, textContent: humanize(key) }),
        renderArray(object, key, { onChange: context.onChange }),
      );
      group.setAttribute("aria-labelledby", labelId);
      anchors.set(group, { parent: object, key });
      fields.append(group);
    } else if (isObject(value)) {
      const group = element(
        "fieldset",
        { className: "group field-wide" },
        element("legend", { className: "group-label", textContent: humanize(key) }),
        renderObjectFields(value, context),
      );
      anchors.set(group, { parent: object, key });
      fields.append(group);
    } else {
      fields.append(renderField(object, key, { onChange: context.onChange }));
    }
  }
  return fields;
}

function itemTitle(item) {
  const ref = isObject(item.ref) ? item.ref : {};
  const title =
    text(item.name) ??
    text(item.title) ??
    text(item.institution) ??
    text(item.organization) ??
    text(item.language) ??
    text(item.network) ??
    text(ref.name) ??
    text(item.ref) ??
    text(item.position) ??
    text(item.id) ??
    text(item.alt) ??
    text(item.src);
  const meta = [];
  const position = text(item.position) ?? text(ref.position);
  if (position && position !== title) meta.push(position);
  const study = [text(item.studyType), text(item.area)].filter(Boolean).join(", ");
  if (study) meta.push(study);
  if (text(item.startDate)) meta.push(`${item.startDate} to ${text(item.endDate) ?? "present"}`);
  else if (text(ref.startDate)) meta.push(`From ${ref.startDate}`);
  if (!meta.length) {
    const excerpt =
      text(item.text) ??
      text(item.summary) ??
      text(item.description) ??
      text(item.caption) ??
      text(item.fluency) ??
      (Array.isArray(item.keywords) ? item.keywords.slice(0, 5).join(", ") : undefined);
    if (excerpt) meta.push(excerpt.length > 90 ? `${excerpt.slice(0, 87)}...` : excerpt);
  }
  return { title, meta: meta.join(" · ") };
}

function collectSamples(value, key, samples = []) {
  if (Array.isArray(value)) value.forEach((item) => collectSamples(item, key, samples));
  else if (isObject(value)) {
    for (const [name, child] of Object.entries(value)) {
      if (name === key && Array.isArray(child)) samples.push(...child);
      collectSamples(child, key, samples);
    }
  }
  return samples;
}

// Remembers what each list's entries looked like when the file was loaded, so a list emptied in the editor can still grow entries of the same shape.
function rememberShapes(value, found = new Map()) {
  if (Array.isArray(value)) value.forEach((item) => rememberShapes(item, found));
  else if (isObject(value)) {
    for (const [name, child] of Object.entries(value)) {
      if (Array.isArray(child) && child.length)
        found.set(name, [...(found.get(name) ?? []), ...structuredClone(child)]);
      rememberShapes(child, found);
    }
  }
  return found;
}

function templateObject(objects) {
  const result = {};
  const blanks = new Set();
  for (const key of new Set(objects.flatMap((object) => Object.keys(object)))) {
    const values = objects.map((object) => object[key]).filter((value) => value !== undefined);
    const first = values[0];
    if (Array.isArray(first)) {
      result[key] = [];
      blanks.add(key);
    } else if (isObject(first)) {
      result[key] = templateObject(values.filter(isObject));
      blanks.add(key);
    } else if (typeof first === "number") result[key] = first;
    else if (typeof first === "boolean") result[key] = false;
    else {
      result[key] = "";
      blanks.add(key);
    }
  }
  templated.set(result, blanks);
  return result;
}

function newItem(list, key) {
  const doc = docs.get(active);
  let samples = list.length ? list : collectSamples(doc.data, key);
  if (!samples.length) samples = doc.shapes?.get(key) ?? [];
  if (!samples.length && active === "resume" && resumeItems[key]) samples = [resumeItems[key]];
  const objects = samples.filter(isObject);
  if (objects.length) return templateObject(objects);
  return samples.some((sample) => typeof sample === "number") ? 0 : "";
}

function itemActions(list, index, name, draw) {
  const button = (action, label, disabled, handler) => {
    const node = element(
      "button",
      { type: "button", className: "icon-btn", disabled, title: label },
      icon(action),
    );
    node.dataset.action = action;
    node.setAttribute("aria-label", `${label}: ${name}`);
    node.addEventListener("click", handler);
    return node;
  };
  const move = (offset) => () => {
    const target = index + offset;
    [list[index], list[target]] = [list[target], list[index]];
    markDirty();
    const action =
      target === 0 ? "down" : target === list.length - 1 ? "up" : offset < 0 ? "up" : "down";
    draw({ index: target, action });
    announce(`Moved ${name} to position ${target + 1} of ${list.length}.`);
  };
  return element(
    "div",
    { className: "row-actions" },
    button("up", "Move up", index === 0, move(-1)),
    button("down", "Move down", index === list.length - 1, move(1)),
    button("remove", "Remove", false, () => {
      list.splice(index, 1);
      markDirty();
      draw(
        list.length
          ? { index: Math.min(index, list.length - 1), action: "primary" }
          : { add: true },
      );
      announce(`Removed ${name}. Save to apply, or discard changes to restore it.`);
    }),
  );
}

function renderArray(parent, key, context = {}) {
  const container = element("div", { className: "list-editor" });
  anchors.set(container, { parent, key });
  const label = capitalize(singular(key));
  const draw = (focus) => {
    const list = parent[key];
    let items;
    if (!list.length) {
      items = element("p", {
        className: "empty-list",
        textContent: `No ${singular(key)} entries yet.`,
      });
    } else {
      const long =
        longListKeys.has(key) ||
        list.some((value) => typeof value === "string" && value.length > 80);
      items = element("ol", { className: list.some(isObject) ? "item-list" : "value-list" });
      list.forEach((item, index) => {
        const name = `${label} ${index + 1}`;
        const actions = itemActions(list, index, name, draw);
        if (!isObject(item)) {
          const row = element(
            "li",
            { className: "value-row" },
            element("span", {
              className: "value-index",
              textContent: String(index + 1),
              ariaHidden: "true",
            }),
            renderField(list, index, {
              label: name,
              hideLabel: true,
              long,
              onChange: context.onChange,
            }),
            actions,
          );
          anchors.set(row, { parent: list, key: index });
          items.append(row);
          return;
        }
        const bodyId = nextId("item");
        const title = element("span", { className: "item-title" });
        const meta = element("span", { className: "item-meta" });
        const updateTitle = () => {
          const summary = itemTitle(item);
          title.textContent = summary.title ?? name;
          meta.textContent = summary.meta;
          context.onTitle?.(index, summary.title ?? name, summary.meta);
        };
        updateTitle();
        const toggle = element("button", { type: "button", className: "item-toggle" }, title, meta);
        toggle.dataset.action = "primary";
        toggle.setAttribute("aria-controls", bodyId);
        toggle.setAttribute("aria-expanded", String(expanded.has(item)));
        const body = element("div", {
          className: "item-body",
          id: bodyId,
          hidden: !expanded.has(item),
        });
        const fill = () => {
          if (!body.childElementCount)
            body.append(renderObjectFields(item, { onChange: updateTitle }));
        };
        if (expanded.has(item)) fill();
        toggle.addEventListener("click", () => {
          const open = !expanded.has(item);
          if (open) {
            expanded.add(item);
            fill();
          } else expanded.delete(item);
          body.hidden = !open;
          toggle.setAttribute("aria-expanded", String(open));
        });
        const entry = element(
          "li",
          { className: "item" },
          element("div", { className: "item-header" }, toggle, actions),
          body,
        );
        anchors.set(entry, { parent: list, key: index });
        items.append(entry);
      });
    }

    const add = element("button", {
      type: "button",
      className: "wm-btn wm-btn-secondary add-btn",
      textContent: `Add ${singular(key)}`,
    });
    add.addEventListener("click", () => {
      const list = parent[key];
      const item = newItem(list, key);
      list.push(item);
      if (isObject(item)) expanded.add(item);
      markDirty();
      draw({ index: list.length - 1, field: true });
      announce(`Added ${singular(key)} ${list.length}.`);
    });
    container.replaceChildren(items, add);
    if (focus) context.onList?.();

    if (!focus) return;
    if (focus.add) return add.focus();
    const row = items.children?.[focus.index];
    const target = focus.field
      ? row?.querySelector("input, textarea")
      : (row?.querySelector(
          `.item-header [data-action="${focus.action}"], :scope > .row-actions [data-action="${focus.action}"]`,
        ) ?? row?.querySelector("input, textarea"));
    target?.focus();
  };
  draw();
  return container;
}

function renderActive({ keepScroll = false } = {}) {
  const scroll = window.scrollY;
  const doc = docs.get(active);
  for (const tab of document.querySelectorAll('[role="tab"]')) {
    const selected = tab.dataset.doc === active;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    tab.classList.toggle("wm-tab-btn-active", selected);
  }
  byId("editor-panel").setAttribute("aria-labelledby", `tab-${active}`);
  nav.replaceChildren();
  navLinks = new Map();
  hoverAnchor = null;
  hover = null;
  if (!doc) {
    form.replaceChildren(
      element("p", { className: "form-loading", textContent: "Loading resume data..." }),
    );
    return;
  }
  if (doc.error) {
    const retry = element("button", {
      type: "button",
      className: "wm-btn wm-btn-secondary",
      textContent: "Try again",
    });
    retry.addEventListener("click", () => loadDocument(active).then(() => renderActive()));
    form.replaceChildren(
      element(
        "div",
        { className: "load-error", role: "alert" },
        element("p", { textContent: doc.error }),
        element("p", {
          textContent: "Fix the file in your editor; this page reloads it when the file changes.",
        }),
        retry,
      ),
    );
    return;
  }
  const collapsedKeys = collapsedSections[active];
  building = true;
  const sections = Object.entries(doc.data).map(([key, value]) => {
    const sectionId = sectionIdFor(key);
    const headingId = `${sectionId}-heading`;
    const nameId = `${sectionId}-name`;
    const bodyId = `${sectionId}-body`;
    const isCollapsed = collapsedKeys.has(String(key));
    const count = element("span", { className: "section-count" });
    const toggle = element(
      "button",
      { type: "button", className: "section-toggle" },
      sectionIconFor(key),
      element("span", { className: "section-name", id: nameId, textContent: humanize(key) }),
      count,
    );
    toggle.setAttribute("aria-expanded", String(!isCollapsed));
    toggle.setAttribute("aria-controls", bodyId);
    const body = element("div", { className: "section-body", id: bodyId, hidden: isCollapsed });
    const section = element(
      "section",
      { className: `data-section${isCollapsed ? " is-collapsed" : ""}`, id: sectionId },
      element("h2", { id: headingId, className: "section-head" }, toggle),
      body,
    );
    section.setAttribute("aria-labelledby", nameId);
    anchors.set(section, { parent: doc.data, key });
    toggle.addEventListener("click", () =>
      setSectionCollapsed(section, !section.classList.contains("is-collapsed")),
    );
    const showCount = () => {
      const list = doc.data[key];
      count.replaceChildren(
        ...(Array.isArray(list)
          ? [
              String(list.length),
              element("span", {
                className: "visually-hidden",
                textContent: list.length === 1 ? " entry" : " entries",
              }),
            ]
          : []),
      );
    };
    showCount();
    if (Array.isArray(value)) {
      body.append(
        renderArray(doc.data, key, {
          onList: () => {
            showCount();
            renderNav(docs.get(active));
          },
          onTitle: () => {
            if (!building) renderNav(docs.get(active));
          },
        }),
      );
    } else if (isObject(value)) body.append(renderObjectFields(value));
    else body.append(renderField(doc.data, key, { label: humanize(key), hideLabel: true }));
    return section;
  });
  const tools = element(
    "div",
    { className: "form-tools" },
    element("button", { type: "button", className: "text-btn", textContent: "Collapse all" }),
    element("button", { type: "button", className: "text-btn", textContent: "Expand all" }),
  );
  tools.children[0].addEventListener("click", () => setAllSections(true));
  tools.children[1].addEventListener("click", () => setAllSections(false));
  form.replaceChildren(...addSectionTools(doc), tools, ...sections);
  building = false;
  renderNav(doc);
  if (keepScroll) window.scrollTo(0, scroll);
}

// Offers the JSON Resume sections the resume doesn't have yet.
function addSectionTools(doc) {
  if (active !== "resume" || !isObject(doc.data)) return [];
  const missing = resumeSections.filter(({ key }) => !Object.hasOwn(doc.data, key));
  if (!missing.length) return [];
  const headingId = nextId("add-section");
  const buttons = missing.map(({ key, value }) => {
    const button = element(
      "button",
      { type: "button", className: "wm-btn wm-btn-secondary add-section-btn" },
      sectionIconFor(key),
      element("span", { textContent: humanize(key) }),
    );
    button.setAttribute("aria-label", `Add ${humanize(key)} section`);
    button.addEventListener("click", () => addSection(doc, key, value()));
    return button;
  });
  const group = element(
    "div",
    { className: "add-sections", role: "group" },
    element("p", { className: "group-label", id: headingId, textContent: "Add a section" }),
    element("div", { className: "add-section-list" }, ...buttons),
  );
  group.setAttribute("aria-labelledby", headingId);
  return [group];
}

function addSection(doc, key, value) {
  const section = Array.isArray(value)
    ? value.map((item) => {
        const entry = isObject(item) ? templateObject([item]) : item;
        if (isObject(entry)) expanded.add(entry);
        return entry;
      })
    : isObject(value)
      ? templateObject([value])
      : value;
  insertInOrder(doc.data, key, section);
  // An added section that's never filled in isn't saved.
  const blanks = templated.get(doc.data) ?? new Set();
  blanks.add(key);
  templated.set(doc.data, blanks);
  collapsedSections[active].delete(key);
  markDirty();
  renderActive({ keepScroll: true });
  const added = byId(sectionIdFor(key));
  added?.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
  added
    ?.querySelector(".section-body input, .section-body textarea")
    ?.focus({ preventScroll: true });
  announce(`Added the ${humanize(key)} section.`);
}

function persistCollapsed() {
  try {
    localStorage.setItem(
      collapsedStorageKey,
      JSON.stringify(
        Object.fromEntries(Object.entries(collapsedSections).map(([id, keys]) => [id, [...keys]])),
      ),
    );
  } catch {
    // Not persisting the choice is fine.
  }
}

function setSectionCollapsed(section, collapse) {
  const toggle = section.querySelector(":scope > .section-head > .section-toggle");
  const body = section.querySelector(":scope > .section-body");
  if (collapse && body.contains(document.activeElement)) toggle.focus({ preventScroll: true });
  section.classList.toggle("is-collapsed", collapse);
  body.hidden = collapse;
  toggle.setAttribute("aria-expanded", String(!collapse));
  const { key } = anchors.get(section);
  collapsedSections[active][collapse ? "add" : "delete"](String(key));
  persistCollapsed();
}

function setAllSections(collapse) {
  for (const section of form.querySelectorAll(":scope > .data-section"))
    setSectionCollapsed(section, collapse);
  announce(collapse ? "Collapsed all sections." : "Expanded all sections.");
}

// Opens whatever hides a control (a collapsed section or entry) so it can be focused.
function reveal(node) {
  const section = node.closest(".data-section");
  if (section?.classList.contains("is-collapsed")) setSectionCollapsed(section, false);
  for (
    let body = node.closest(".item-body");
    body;
    body = body.parentElement?.closest(".item-body")
  ) {
    if (body.hidden) form.querySelector(`[aria-controls="${body.id}"]`)?.click();
  }
}

// The side navigation lists each section and, for lists of entries, the entries themselves.
function renderNav(doc) {
  navLinks = new Map();
  nav.replaceChildren();
  if (!doc || doc.error) return;
  for (const [key, value] of Object.entries(doc.data)) {
    const link = element(
      "a",
      { href: `#${sectionIdFor(key)}` },
      sectionIconFor(key),
      element("span", { textContent: humanize(key) }),
    );
    link.dataset.section = String(key);
    navLinks.set(String(key), link);
    const item = element("li", {}, link);
    if (Array.isArray(value) && value.some(isObject)) {
      const entries = element("ol", { className: "nav-items" });
      const label = capitalize(singular(key));
      const summaries = value.map((entry, index) => {
        const summary = isObject(entry) ? itemTitle(entry) : {};
        return { title: summary.title ?? `${label} ${index + 1}`, meta: summary.meta ?? "" };
      });
      value.forEach((entry, index) => {
        if (!isObject(entry)) return;
        const { title, meta } = summaries[index];
        // Entries that share a name (two roles at one employer) are told apart by the start of their details.
        const twin = summaries.some((other, at) => at !== index && other.title === title);
        const qualifier = twin ? meta.split(" · ")[0] : "";
        const entryLink = element("a", {
          href: `#${sectionIdFor(key)}`,
          textContent: qualifier ? `${title} · ${qualifier}` : title,
          title: meta ? `${title}: ${meta}` : title,
        });
        entryLink.dataset.section = String(key);
        entryLink.dataset.item = String(index);
        navLinks.set(`${key}:${index}`, entryLink);
        entries.append(element("li", {}, entryLink));
      });
      item.append(entries);
    }
    nav.append(item);
  }
  markNav();
}

// Keeps a link inside the scrolling navigation without moving the page.
function keepInView(container, node) {
  const box = container.getBoundingClientRect();
  const rect = node.getBoundingClientRect();
  if (rect.top < box.top) container.scrollTop -= box.top - rect.top + 8;
  else if (rect.bottom > box.bottom) container.scrollTop += rect.bottom - box.bottom + 8;
}

function markNav() {
  const [section, index] = follow?.path ?? [];
  const current =
    section === undefined
      ? null
      : (navLinks.get(typeof index === "number" ? `${section}:${index}` : String(section)) ??
        navLinks.get(String(section)) ??
        null);
  for (const link of nav.querySelectorAll("a[aria-current]")) {
    if (link !== current) link.removeAttribute("aria-current");
  }
  if (current && current.getAttribute("aria-current") !== "location") {
    current.setAttribute("aria-current", "location");
    keepInView(nav.closest(".section-nav"), current);
  }
}

function openItem(section, index) {
  setSectionCollapsed(section, false);
  const entry = section.querySelector(
    `:scope > .section-body > .list-editor > .item-list > :nth-child(${index + 1})`,
  );
  if (!entry) return;
  const toggle = entry.querySelector(":scope > .item-header > .item-toggle");
  if (toggle?.getAttribute("aria-expanded") === "false") toggle.click();
  entry.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
  (toggle ?? entry.querySelector("input, textarea"))?.focus({ preventScroll: true });
}

function dirtyDocs() {
  return [...docs].filter(([, doc]) => doc.dirty);
}

function updateChrome() {
  for (const tab of document.querySelectorAll('[role="tab"]')) {
    tab.querySelector(".tab-dirty").hidden = !docs.get(tab.dataset.doc)?.dirty;
  }
  const dirty = dirtyDocs();
  byId("save").disabled = saving || !dirty.length;
  byId("discard").disabled = saving || !dirty.length;
  const conflicted = [...docs].find(([, doc]) => doc.conflict);
  byId("conflict").hidden = !conflicted;
  if (conflicted) {
    byId("conflict-message").textContent =
      `${files[conflicted[0]]} changed on disk after you started editing. ` +
      "Reload it to see the new version and lose your unsaved edits to it, or keep your edits and replace the file when you save.";
    byId("conflict").dataset.doc = conflicted[0];
  }
  scheduleChanges();
  liveUpdates?.retry();
}

function markDirty() {
  const doc = docs.get(active);
  doc.revision++;
  if (!doc.dirty) {
    doc.dirty = true;
    updateChrome();
  }
  setStatus(
    `Unsaved changes in ${dirtyDocs()
      .map(([id]) => files[id])
      .join(" and ")}`,
  );
  scheduleChanges();
}

async function loadDocument(id) {
  const previous = docs.get(id);
  const shapes = previous?.shapes ?? new Map();
  try {
    const response = await fetch(api(id));
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    if (standalone) {
      files[id] = body.path;
      byId("tab-resume").firstChild.textContent = `${body.path} `;
    }
    for (const [name, samples] of rememberShapes(body.data)) shapes.set(name, samples);
    docs.set(id, {
      data: body.data,
      hash: body.hash,
      dirty: false,
      conflict: false,
      revision: 0,
      shapes,
      stale: new Set(previous?.stale),
    });
    if (previous?.hash) docs.get(id).stale.add(previous.hash);
  } catch (error) {
    docs.set(id, {
      error: error.message,
      shapes,
      stale: new Set(previous?.stale),
      hash: previous?.hash,
    });
  }
  updateChrome();
}

// Empty fields, lists and groups that came from a template, and were never filled in, aren't saved.
const isBlank = (value) =>
  (typeof value === "string" && !value.trim()) ||
  (Array.isArray(value) && !value.length) ||
  (isObject(value) && !Object.keys(value).length);

function prune(value, stats) {
  if (Array.isArray(value)) {
    for (let index = value.length - 1; index >= 0; index--) {
      const item = value[index];
      prune(item, stats);
      const blankText = typeof item === "string" && !item.trim();
      const blankTemplate = isObject(item) && templated.has(item) && !Object.keys(item).length;
      if (blankText || blankTemplate) {
        value.splice(index, 1);
        stats.removed++;
      }
    }
  } else if (isObject(value)) {
    const blanks = templated.get(value);
    for (const [key, child] of Object.entries(value)) {
      prune(child, stats);
      if (blanks?.has(key) && isBlank(child)) {
        delete value[key];
        stats.removed++;
      }
    }
  }
}

// Same pruning as prune(), applied to a copy so the pane can show what a save would write.
function prunedCopy(value) {
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      const copy = prunedCopy(item);
      const blankText = typeof copy === "string" && !copy.trim();
      const blankTemplate = isObject(item) && templated.has(item) && !Object.keys(copy).length;
      return blankText || blankTemplate ? [] : [copy];
    });
  }
  if (isObject(value)) {
    const blanks = templated.get(value);
    return Object.fromEntries(
      Object.entries(value)
        .map(([key, child]) => [key, prunedCopy(child)])
        .filter(([key, child]) => !(blanks?.has(key) && isBlank(child))),
    );
  }
  return value;
}

function scheduleChanges({ immediate = false } = {}) {
  schedulePreview({ immediate });
  clearTimeout(changesTimer);
  changesRevision++;
  if (!changesOpen) return;
  byId("changes-file").textContent = files[active];
  const doc = docs.get(active);
  if (!doc || doc.error) {
    showChanges({
      message: doc?.error ? `${files[active]} could not be loaded.` : "Loading JSON...",
    });
    return;
  }
  changesStale = true;
  changesTimer = setTimeout(() => loadChanges(active), immediate ? 0 : 200);
}

async function loadChanges(id) {
  const revision = changesRevision;
  try {
    const response = await fetch(`${api(id)}/diff`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: prunedCopy(docs.get(id).data) }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    if (revision === changesRevision) showChanges(body);
  } catch (error) {
    if (revision === changesRevision)
      showChanges({ message: `Could not preview the JSON: ${error.message}`, tone: "error" });
  }
}

// Marks the part of a removed/added line pair that differs, so one edited sentence stands out.
function changedSpan(oldText, newText) {
  let start = 0;
  while (start < oldText.length && start < newText.length && oldText[start] === newText[start])
    start++;
  let end = 0;
  while (
    end < oldText.length - start &&
    end < newText.length - start &&
    oldText[oldText.length - 1 - end] === newText[newText.length - 1 - end]
  )
    end++;
  const shared = start + end;
  if (shared < Math.min(oldText.length, newText.length) * 0.3) return undefined;
  return { start, end };
}

function codeCell(line, span) {
  const cell = element("td", { className: "diff-code" });
  if (!span || line.text.length === span.start + span.end) {
    cell.textContent = line.text;
    return cell;
  }
  cell.append(
    line.text.slice(0, span.start),
    element("mark", { textContent: line.text.slice(span.start, line.text.length - span.end) }),
    line.text.slice(line.text.length - span.end),
  );
  return cell;
}

// Pairs a run of removed lines with an equally long run of added lines and marks what differs within each pair.
function pairedSpans(lines) {
  const spans = new Map();
  for (let index = 0; index < lines.length; index++) {
    if (lines[index].type !== "del" || lines[index - 1]?.type === "del") continue;
    let end = index;
    while (lines[end]?.type === "del") end++;
    const removed = end - index;
    let added = 0;
    while (lines[end + added]?.type === "add") added++;
    if (removed !== added) continue;
    for (let offset = 0; offset < removed; offset++) {
      const span = changedSpan(lines[index + offset].text, lines[end + offset].text);
      if (span) {
        spans.set(lines[index + offset], span);
        spans.set(lines[end + offset], span);
      }
    }
  }
  return spans;
}

function renderDiff(result) {
  const { lines, hunks } = result;
  const full = changesView === "full";
  const spans = pairedSpans(lines);
  const rows = Array.from({ length: lines.length });
  const signs = { context: " ", add: "+", del: "-" };
  const table = element(
    "table",
    { className: "diff" },
    element("caption", {
      className: "visually-hidden",
      textContent: `${full ? "JSON" : "Changes"} for ${result.path}`,
    }),
  );
  for (const group of full ? [{ from: 0, to: lines.length }] : hunks) {
    const body = element("tbody");
    if (!full) {
      body.append(
        element(
          "tr",
          { className: "diff-hunk" },
          element("th", {
            colSpan: 4,
            scope: "colgroup",
            textContent: `@@ -${group.oldStart},${group.oldLines} +${group.newStart},${group.newLines} @@`,
          }),
        ),
      );
    }
    for (let index = group.from; index < group.to; index++) {
      const line = lines[index];
      const row = element(
        "tr",
        { className: `diff-${line.type}` },
        element("td", { className: "diff-num", textContent: line.oldNumber ?? "" }),
        element("td", { className: "diff-num", textContent: line.newNumber ?? "" }),
        element("td", { className: "diff-sign", textContent: signs[line.type] }),
        codeCell(line, spans.get(line)),
      );
      rows[index] = row;
      body.append(row);
    }
    table.append(body);
  }
  return { table, rows };
}

function showChanges(result) {
  changesStale = false;
  const top = changesBody.scrollTop;
  const stat = byId("changes-stat");
  const note = (message, tone) => {
    stat.replaceChildren();
    const empty = element("p", { className: "changes-empty", textContent: message });
    if (tone === "error") empty.setAttribute("role", "alert");
    changesBody.dataset.tone = tone ?? "";
    changesBody.replaceChildren(empty);
    applyMarks();
  };
  if (result.message) {
    shown = null;
    note(result.message, result.tone);
    return;
  }
  stat.replaceChildren(
    ...(result.added || result.removed
      ? [
          element("span", { className: "stat-add", textContent: `+${result.added}` }),
          " ",
          element("span", { className: "stat-del", textContent: `-${result.removed}` }),
          " lines",
        ]
      : ["No changes"]),
  );
  shown = { result, lines: result.lines, rows: [], indexByNew: [], jsonIndex: undefined };
  result.lines.forEach((line, index) => {
    if (line.newNumber) shown.indexByNew[line.newNumber] = index;
  });
  if (changesView === "changes" && !result.hunks.length) {
    note(
      docs.get(active)?.dirty
        ? `No differences from ${files[active]} on disk.`
        : `No unsaved changes in ${files[active]}.`,
    );
    return;
  }
  const { table, rows } = renderDiff(result);
  shown.rows = rows;
  changesBody.dataset.tone = "";
  changesBody.replaceChildren(table);
  changesBody.scrollTop = top;
  applyMarks();
}

function pathOf(root, target, path = []) {
  if (root === target) return path;
  if (root === null || typeof root !== "object") return null;
  for (const [step, child] of Object.entries(root)) {
    const found = pathOf(child, target, [...path, Array.isArray(root) ? Number(step) : step]);
    if (found) return found;
  }
  return null;
}

function formatPath(path) {
  return path.reduce(
    (name, step) =>
      typeof step === "number" ? `${name}[${step}]` : name ? `${name}.${step}` : step,
    "",
  );
}

function jsonIndexFor(lines) {
  try {
    return indexJson(
      `${lines
        .filter((line) => line.type !== "del")
        .map((line) => line.text)
        .join("\n")}\n`,
    );
  } catch {
    return null;
  }
}

function scrollRowsIntoView(first, last) {
  const box = changesBody.getBoundingClientRect();
  const top = first.getBoundingClientRect().top;
  const bottom = last.getBoundingClientRect().bottom;
  if (top >= box.top && bottom <= box.bottom) {
    // The target is already on screen: stop any smooth scroll still heading somewhere else.
    changesBody.scrollTo({ top: changesBody.scrollTop, behavior: "auto" });
    return false;
  }
  const height = bottom - top;
  const margin =
    height > changesBody.clientHeight - 48 ? 24 : (changesBody.clientHeight - height) / 2;
  changesBody.scrollTo({
    top: changesBody.scrollTop + (top - box.top) - margin,
    behavior: reducedMotion() ? "auto" : "smooth",
  });
  return true;
}

const describeRange = (range) =>
  range.startLine === range.endLine
    ? `line ${range.startLine}`
    : `lines ${range.startLine}-${range.endLine}`;

// The rows of the shown JSON that belong to a path; `range` is missing when the path is not in the JSON yet.
function rangeRows(path) {
  if (!changesOpen || !shown) return { rows: [], active: false };
  shown.jsonIndex ??= jsonIndexFor(shown.lines) ?? false;
  const range = shown.jsonIndex ? shown.jsonIndex.find(path) : null;
  const rows = [];
  if (range) {
    for (
      let index = shown.indexByNew[range.startLine];
      index <= shown.indexByNew[range.endLine];
      index++
    ) {
      if (shown.rows[index]) rows.push(shown.rows[index]);
    }
  }
  return { rows, range, active: true };
}

function showLabel() {
  const sameAsFollow = hover && follow && formatPath(hover.path) === formatPath(follow.path);
  const message = (!sameAsFollow && labels.hover) || labels.follow;
  const label = byId("changes-focus");
  label.textContent = message;
}

// Highlights, and on a new focus scrolls to, the lines of the JSON for the form control, item or section in focus.
function applyFollow() {
  for (const row of highlighted) row.classList.remove("diff-focus");
  highlighted = [];
  labels.follow = "";
  if (follow) {
    const name = formatPath(follow.path);
    labels.follow = `Following ${name}`;
    const { rows, range, active: open } = rangeRows(follow.path);
    if (open && !range) labels.follow = `Following ${name}: not in the JSON yet`;
    else if (open) {
      highlighted = rows;
      for (const row of rows) row.classList.add("diff-focus");
      labels.follow = rows.length
        ? `Following ${name}, ${describeRange(range)}`
        : `${name}, ${describeRange(range)}: unchanged, so hidden by Changes only`;
      // Re-rendering the table cancels a smooth scroll in flight, so a render soon after one starts retries it.
      const settling = follow.settleUntil > performance.now();
      if ((follow.scroll || settling) && !changesStale && rows.length) {
        follow.scroll = false;
        if (scrollRowsIntoView(rows[0], rows.at(-1))) follow.settleUntil = performance.now() + 900;
      }
    }
  }
  showLabel();
}

// Lighter than the focus highlight and never scrolls: it only shows what the pointer is over.
function applyHover() {
  for (const row of hoverRows) row.classList.remove("diff-hover");
  hoverRows = [];
  labels.hover = "";
  if (hover) {
    const name = formatPath(hover.path);
    labels.hover = `Hovering ${name}`;
    const { rows, range, active: open } = rangeRows(hover.path);
    if (open && !range) labels.hover = `Hovering ${name}: not in the JSON yet`;
    else if (open) {
      hoverRows = rows;
      for (const row of rows) row.classList.add("diff-hover");
      const box = changesBody.getBoundingClientRect();
      const visible = rows.some((row) => {
        const rect = row.getBoundingClientRect();
        return rect.bottom > box.top && rect.top < box.bottom;
      });
      labels.hover = rows.length
        ? `Hovering ${name}, ${describeRange(range)}${visible ? "" : " (out of view)"}`
        : `${name}, ${describeRange(range)}: unchanged, so hidden by Changes only`;
    }
  }
  showLabel();
}

function applyMarks() {
  applyFollow();
  applyHover();
}

function setHover(anchor) {
  if (anchor === hoverAnchor) return;
  hoverAnchor = anchor;
  const doc = docs.get(active);
  const base = anchor && doc && !doc.error ? pathOf(doc.data, anchor.parent) : null;
  hover = base ? { path: [...base, anchor.key] } : null;
  applyHover();
}

const hoverTargets = ".field, .value-row, .item-header, .section-head, .group-label";
function anchorUnderPointer(node) {
  for (let step = node.closest?.(hoverTargets); step && step !== form; step = step.parentElement) {
    const anchor = anchors.get(step);
    if (anchor) return anchor;
  }
  return null;
}

function followAnchor(anchor) {
  const doc = docs.get(active);
  const base = doc && !doc.error ? pathOf(doc.data, anchor.parent) : null;
  if (!base) return;
  follow = { path: [...base, anchor.key], scroll: true };
  applyFollow();
  markNav();
}

function setChangesView(view) {
  changesView = view;
  try {
    localStorage.setItem(viewStorageKey, view);
  } catch {
    // Not persisting the choice is fine.
  }
  for (const button of document.querySelectorAll(".view-switch button")) {
    button.setAttribute("aria-pressed", String(button.dataset.view === view));
  }
  if (follow) follow.scroll = true;
  if (shown) showChanges(shown.result);
}

function storePane() {
  try {
    localStorage.setItem(
      changesStorageKey,
      changesOpen && previewOpen
        ? "both"
        : changesOpen
          ? "open"
          : previewOpen
            ? "preview"
            : "closed",
    );
  } catch {
    // Not persisting the choice is fine.
  }
  const root = document.documentElement;
  root.toggleAttribute("data-changes", changesOpen || previewOpen);
  root.toggleAttribute("data-json-open", changesOpen);
  root.toggleAttribute("data-preview-open", previewOpen);
  for (const pane of panes) if (pane.open()) applyPaneWidth(pane, pane.width);
}

// The JSON and Preview panes sit side by side only when there's room for both next to the form.
const roomForBoth = matchMedia("(min-width: 90rem)");
const editorLayout = byId("editor-panel");
const minPaneWidth = 320;
const minFormWidth = 320;
const panes = [
  {
    id: "json",
    element: changesPane,
    splitter: byId("json-splitter"),
    key: "resume-editor-json-width",
    open: () => changesOpen,
  },
  {
    id: "preview",
    element: previewPane,
    splitter: byId("preview-splitter"),
    key: "resume-editor-preview-width",
    open: () => previewOpen,
  },
];
for (const pane of panes) pane.width = Number(readStored(pane.key)) || 0;

function readStored(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function columnGap() {
  return parseFloat(getComputedStyle(editorLayout).columnGap) || 0;
}

function maxPaneWidth(pane) {
  const layout = editorLayout.getBoundingClientRect();
  const nav = editorLayout.querySelector(".section-nav")?.getBoundingClientRect().width ?? 0;
  const others = panes
    .filter((other) => other !== pane && other.open())
    .reduce((sum, other) => sum + other.element.getBoundingClientRect().width + columnGap(), 0);
  return Math.max(minPaneWidth, layout.width - nav - columnGap() * 2 - minFormWidth - others);
}

// A width of 0 means the default split.
function applyPaneWidth(pane, width, { store = false } = {}) {
  pane.width = width ? Math.round(Math.min(Math.max(width, minPaneWidth), maxPaneWidth(pane))) : 0;
  const property = `--${pane.id}-width`;
  if (pane.width) editorLayout.style.setProperty(property, `${pane.width}px`);
  else editorLayout.style.removeProperty(property);
  pane.splitter.setAttribute(
    "aria-valuenow",
    String(Math.round(pane.element.getBoundingClientRect().width || pane.width)),
  );
  pane.splitter.setAttribute("aria-valuemin", String(minPaneWidth));
  pane.splitter.setAttribute("aria-valuemax", String(Math.round(maxPaneWidth(pane))));
  if (!store) return;
  try {
    if (pane.width) localStorage.setItem(pane.key, String(pane.width));
    else localStorage.removeItem(pane.key);
  } catch {
    // Not persisting the width is fine.
  }
}

// Fixes the other open panes at their current size, so only the form gives up or takes space.
function pinOtherPanes(pane) {
  for (const other of panes) {
    if (other !== pane && other.open() && !other.width)
      applyPaneWidth(other, other.element.getBoundingClientRect().width);
  }
}

for (const pane of panes) {
  const { splitter } = pane;
  const currentWidth = () => pane.width || pane.element.getBoundingClientRect().width;
  splitter.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    splitter.setPointerCapture(event.pointerId);
    splitter.focus();
    pinOtherPanes(pane);
    document.documentElement.toggleAttribute("data-resizing", true);
    splitter.toggleAttribute("data-active", true);
    const right = pane.element.getBoundingClientRect().right;
    const move = (moveEvent) => applyPaneWidth(pane, right - moveEvent.clientX - columnGap() / 2);
    const end = () => {
      document.documentElement.toggleAttribute("data-resizing", false);
      splitter.toggleAttribute("data-active", false);
      splitter.removeEventListener("pointermove", move);
      splitter.removeEventListener("pointerup", end);
      splitter.removeEventListener("pointercancel", end);
      for (const each of panes) if (each.open()) applyPaneWidth(each, each.width, { store: true });
    };
    splitter.addEventListener("pointermove", move);
    splitter.addEventListener("pointerup", end);
    splitter.addEventListener("pointercancel", end);
  });
  splitter.addEventListener("dblclick", () => applyPaneWidth(pane, 0, { store: true }));
  splitter.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? 64 : 16;
    const keys = {
      ArrowLeft: () => currentWidth() + step,
      ArrowRight: () => currentWidth() - step,
      Home: () => maxPaneWidth(pane),
      End: () => minPaneWidth,
    };
    if (!keys[event.key]) return;
    event.preventDefault();
    pinOtherPanes(pane);
    applyPaneWidth(pane, keys[event.key](), { store: true });
  });
}
window.addEventListener("resize", () => {
  for (const pane of panes) if (pane.open() && pane.width) applyPaneWidth(pane, pane.width);
});
roomForBoth.addEventListener("change", () => {
  if (!roomForBoth.matches && changesOpen && previewOpen) setChangesOpen(false);
});

function setChangesOpen(open) {
  changesOpen = open;
  if (open && previewOpen && !roomForBoth.matches) setPreviewOpen(false);
  changesPane.hidden = !open;
  toggleChanges.setAttribute("aria-pressed", String(open));
  storePane();
  scheduleChanges({ immediate: true });
}

const previewFrames = byId("preview-frames");
const themeSelect = byId("theme-select");
let previewInfo = { themes: [], theme: undefined, live: false };
let previewTimer;
let previewRevision = 0;
let previewScroll = 0;
let previewLoad = 0;
const frames = [0, 1].map(() => {
  const frame = element("iframe", { title: "Resume preview" });
  // Scripts run in an opaque origin, so theme code can't call the editor's documents API.
  frame.setAttribute("sandbox", "allow-scripts allow-popups allow-popups-to-escape-sandbox");
  frame.dataset.standby = "";
  previewFrames.append(frame);
  return frame;
});
let shownFrame = frames[1];

// Opens links in a new tab, restores the scroll position across re-renders, and tells the editor
// when the page has loaded, so the editor knows the load event came from this render.
// Sandboxed frames can't use Web Storage, so the shim gives themes an in-memory stand-in that the
// editor keeps across re-renders, and never writes to the editor's own storage.
let previewStorage = {};
const maxPreviewStorage = 64 * 1024;

function withPreviewShim(html, scroll, load) {
  const seed = JSON.stringify(previewStorage).replace(/</g, "\\u003c");
  const shim =
    '<base target="_blank"><script>(() => {' +
    'const post = () => parent.postMessage({ resumePreviewScroll: scrollY }, "*");' +
    `const data = ${seed};` +
    'const save = () => parent.postMessage({ resumePreviewStorage: data }, "*");' +
    "const storage = {" +
    "get length() { return Object.keys(data).length; }," +
    "key: (i) => Object.keys(data)[i] ?? null," +
    "getItem: (k) => (Object.hasOwn(data, k) ? data[k] : null)," +
    "setItem: (k, v) => { data[k] = String(v); save(); }," +
    "removeItem: (k) => { delete data[k]; save(); }," +
    "clear: () => { for (const k in data) delete data[k]; save(); } };" +
    'for (const name of ["localStorage", "sessionStorage"]) {' +
    "try { Object.defineProperty(window, name, { value: storage, configurable: true }); } catch {} }" +
    `const target = ${Math.round(scroll)};` +
    'addEventListener("DOMContentLoaded", () => {' +
    "scrollTo(0, target);" +
    `parent.postMessage({ resumePreviewLoaded: ${load} }, "*");` +
    "post(); });" +
    // Images and fonts can still change the page height after the swap.
    'addEventListener("load", () => { if (scrollY < target) scrollTo(0, target); });' +
    'addEventListener("scroll", post, { passive: true });' +
    "})();</script>";
  const page = deferRemoteStyles(html);
  const anchor = page.match(/<head[^>]*>/i) ?? page.match(/<html[^>]*>/i);
  if (!anchor) return shim + page;
  const at = anchor.index + anchor[0].length;
  return page.slice(0, at) + shim + page.slice(at);
}

// A theme's remote stylesheets, such as web fonts, would otherwise block the preview from showing
// anything until they load, which can take minutes when the network stalls.
function deferRemoteStyles(html) {
  return html.replace(/<link\b[^>]*>/gi, (tag) =>
    /\brel\s*=\s*["']?stylesheet\b/i.test(tag) &&
    /\bhref\s*=\s*["']?(?:https?:)?\/\//i.test(tag) &&
    !/\b(?:media|onload)\s*=/i.test(tag)
      ? tag.replace(/\s*\/?>$/, ` media="print" onload="this.media='all'">`)
      : tag,
  );
}

// Renders into the hidden frame, and swaps it in once the render has loaded, so updates don't flash.
// A page whose scripts wait on a slow resource is swapped in anyway after a moment.
let pendingFrame;
function showPreview(html) {
  const load = ++previewLoad;
  pendingFrame = frames.find((frame) => frame !== shownFrame);
  pendingFrame.srcdoc = withPreviewShim(html, previewScroll, load);
  const frame = pendingFrame;
  setTimeout(() => previewLoaded(frame, load), 1500);
}

function previewLoaded(frame, load) {
  if (frame !== pendingFrame || load !== previewLoad) return;
  pendingFrame = undefined;
  frame.removeAttribute("data-standby");
  shownFrame.dataset.standby = "";
  shownFrame = frame;
}

function previewMessage(hint, state = "", tone) {
  byId("preview-hint").textContent = hint;
  byId("preview-hint").dataset.tone = tone ?? "";
  byId("preview-state").textContent = state;
}

function schedulePreview({ immediate = false } = {}) {
  clearTimeout(previewTimer);
  previewRevision++;
  if (!previewOpen || !previewInfo.live) return;
  previewTimer = setTimeout(loadLivePreview, immediate ? 0 : 300);
}

async function loadLivePreview() {
  const revision = previewRevision;
  const loaded = Object.keys(files).filter((id) => docs.get(id) && !docs.get(id).error);
  if (!loaded.length) {
    previewMessage("The resume could not be loaded, so there is nothing to preview.", "", "error");
    return;
  }
  try {
    const response = await fetch("/__resume-preview/api/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        documents: Object.fromEntries(loaded.map((id) => [id, prunedCopy(docs.get(id).data)])),
      }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    if (revision !== previewRevision) return;
    showPreview(body.html);
    previewMessage(
      "Shows your edits as you type, before you save. Links open in a new tab.",
      dirtyDocs().length ? "Unsaved edits" : "Saved",
    );
  } catch (error) {
    if (revision === previewRevision)
      previewMessage(`Could not render the preview: ${error.message}`, "Out of date", "error");
  }
}

// Used when the integration can't render unsaved edits: shows the last build of the saved files.
async function loadSavedPreview() {
  if (!previewOpen || previewInfo.live) return;
  const load = previewLoad;
  try {
    const response = await fetch("/resume-long.html", { cache: "no-store" });
    if (!response.ok) throw new Error("No build is available yet.");
    const html = (await response.text()).replace(
      /<script\b[^>]*\bsrc="\/@vite\/client"[^>]*>\s*<\/script>/g,
      "",
    );
    if (load !== previewLoad || !previewOpen) return;
    showPreview(html);
    previewMessage("Shows the last build of the saved files. Save to update it.", "Saved version");
  } catch (error) {
    previewMessage(error.message, "", "error");
  }
}

function setPreviewOpen(open) {
  previewOpen = open;
  if (open && changesOpen && !roomForBoth.matches) setChangesOpen(false);
  previewPane.hidden = !open;
  togglePreview.setAttribute("aria-pressed", String(open));
  storePane();
  if (!open) return;
  if (previewInfo.live) schedulePreview({ immediate: true });
  else loadSavedPreview();
}

function showThemes() {
  byId("theme-picker").hidden = previewInfo.themes.length < 2;
  themeSelect.replaceChildren(
    ...previewInfo.themes.map(({ id, label }) => element("option", { value: id }, label)),
  );
  if (previewInfo.theme) themeSelect.value = previewInfo.theme;
}

async function loadPreviewInfo() {
  try {
    const response = await fetch("/__resume-preview/api/preview");
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    previewInfo = body;
  } catch (error) {
    previewMessage(`Could not load the preview settings: ${error.message}`, "", "error");
  }
  showThemes();
}

async function selectTheme(theme) {
  const previous = previewInfo.theme;
  themeSelect.disabled = true;
  try {
    const response = await fetch("/__resume-preview/api/preview/theme", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    themeChanged(body.theme);
    announce(`Theme changed to ${themeSelect.selectedOptions[0]?.textContent ?? theme}.`);
  } catch (error) {
    themeSelect.value = previous;
    setStatus(`Could not change the theme: ${error.message}`, "error");
  } finally {
    themeSelect.disabled = false;
  }
}

function themeChanged(theme) {
  if (!theme || theme === previewInfo.theme) return;
  previewInfo.theme = theme;
  themeSelect.value = theme;
  schedulePreview({ immediate: true });
}

async function save() {
  if (saving || !dirtyDocs().length) return;
  const invalid = form.querySelector('[aria-invalid="true"]');
  if (invalid) {
    reveal(invalid);
    invalid.focus();
    setStatus("Fix the highlighted field before saving.", "error");
    return;
  }
  saving = true;
  updateChrome();
  setStatus("Saving...");
  const stats = { removed: 0 };
  try {
    for (const [id, doc] of dirtyDocs()) {
      const pruned = stats.removed;
      prune(doc.data, stats);
      // Entries pruned from the data must leave the form too, or edits typed into them while saving would be lost.
      if (stats.removed > pruned && id === active) renderActive({ keepScroll: true });
      const revision = doc.revision;
      const response = await fetch(api(id), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: doc.data, baseHash: doc.hash }),
      });
      const body = await response.json();
      if (response.status === 409) doc.conflict = true;
      if (!response.ok) throw new Error(body.error);
      doc.stale.add(doc.hash);
      doc.hash = body.hash;
      // Only the version that was sent is saved; anything typed while the request was pending stays unsaved.
      if (doc.revision === revision) doc.dirty = false;
    }
    const removed = stats.removed
      ? ` Removed ${stats.removed} empty ${stats.removed === 1 ? "entry" : "entries"}.`
      : "";
    const pending = dirtyDocs().map(([id]) => files[id]);
    setStatus(
      pending.length
        ? `Saved.${removed} Edits made while saving are not saved yet: ${pending.join(" and ")}.`
        : `Saved.${removed} The preview is rebuilding.`,
      pending.length ? undefined : "success",
    );
  } catch (error) {
    setStatus(`Save failed: ${error.message}`, "error");
  } finally {
    saving = false;
    updateChrome();
  }
}

async function discard() {
  const dirty = dirtyDocs().map(([id]) => id);
  if (
    !dirty.length ||
    !confirm(`Discard unsaved changes to ${dirty.map((id) => files[id]).join(" and ")}?`)
  )
    return;
  await Promise.all(dirty.map(loadDocument));
  renderActive({ keepScroll: true });
  setStatus("Changes discarded.");
}

function selectTab(id, focus) {
  if (id === active) return;
  active = id;
  history.replaceState(null, "", id === "profile" ? "?file=profile" : location.pathname);
  follow = null;
  renderActive();
  scheduleChanges({ immediate: true });
  window.scrollTo(0, 0);
  if (focus) byId(`tab-${id}`).focus();
}

for (const tab of document.querySelectorAll('[role="tab"]')) {
  tab.addEventListener("click", () => selectTab(tab.dataset.doc));
  tab.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const ids = Object.keys(files);
    const index = ids.indexOf(tab.dataset.doc);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? ids.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : -1) + ids.length) % ids.length;
    selectTab(ids[next], true);
  });
}

byId("save").addEventListener("click", save);
byId("discard").addEventListener("click", discard);
toggleChanges.addEventListener("click", () => setChangesOpen(!changesOpen));
togglePreview.addEventListener("click", () => setPreviewOpen(!previewOpen));
themeSelect.addEventListener("change", () => selectTheme(themeSelect.value));
window.addEventListener("message", (event) => {
  const loaded = event.data?.resumePreviewLoaded;
  if (typeof loaded === "number") {
    const frame = frames.find((candidate) => candidate.contentWindow === event.source);
    if (frame) previewLoaded(frame, loaded);
    return;
  }
  const scroll = event.data?.resumePreviewScroll;
  if (event.source === shownFrame.contentWindow && typeof scroll === "number")
    previewScroll = scroll;
  const stored = event.data?.resumePreviewStorage;
  if (
    stored &&
    typeof stored === "object" &&
    frames.some((candidate) => candidate.contentWindow === event.source)
  ) {
    const entries = Object.entries(stored).filter(([, value]) => typeof value === "string");
    if (JSON.stringify(entries).length <= maxPreviewStorage)
      previewStorage = Object.fromEntries(entries);
  }
});
for (const button of document.querySelectorAll(".view-switch button")) {
  button.addEventListener("click", () => setChangesView(button.dataset.view));
}
form.addEventListener("focusin", (event) => {
  for (let node = event.target; node && node !== form; node = node.parentElement) {
    const anchor = anchors.get(node);
    if (anchor) {
      followAnchor(anchor);
      return;
    }
  }
});
nav.addEventListener("click", (event) => {
  const link = event.target.closest("a[data-section]");
  const section = link && byId(sectionIdFor(link.dataset.section));
  if (!section) return;
  if (link.dataset.item !== undefined) {
    event.preventDefault();
    openItem(section, Number(link.dataset.item));
    return;
  }
  if (section.classList.contains("is-collapsed")) setSectionCollapsed(section, false);
  followAnchor(anchors.get(section));
});
form.addEventListener("pointerover", (event) => {
  if (event.pointerType === "mouse" || event.pointerType === "pen")
    setHover(anchorUnderPointer(event.target));
});
form.addEventListener("pointerleave", () => setHover(null));
form.addEventListener("submit", (event) => event.preventDefault());
document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    save();
  }
});
window.addEventListener("beforeunload", (event) => {
  if (dirtyDocs().length) event.preventDefault();
});

byId("reload-from-disk").addEventListener("click", async () => {
  const id = byId("conflict").dataset.doc;
  await loadDocument(id);
  if (id === active) renderActive({ keepScroll: true });
  setStatus(`Reloaded ${files[id]} from disk.`);
  updateChrome();
});
byId("keep-edits").addEventListener("click", async () => {
  const id = byId("conflict").dataset.doc;
  const doc = docs.get(id);
  try {
    const response = await fetch(api(id));
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    doc.stale.add(doc.hash);
    doc.hash = body.hash;
    doc.conflict = false;
    doc.dirty = true;
    setStatus(`Your edits will replace ${files[id]} on disk when you save.`);
  } catch (error) {
    setStatus(`Could not read ${files[id]}: ${error.message}`, "error");
  }
  updateChrome();
});

const buildLabels = {
  queued: "Queued",
  html: "Rendering HTML",
  downloads: "Generating downloads",
  ready: "Preview up to date",
  failed: "Render failed",
};
function updateBuild({ phase, failure }) {
  const badge = byId("build-status");
  badge.textContent = buildLabels[phase];
  badge.dataset.phase = phase;
  const detail = failure?.detail.match(/Error: (.+)/)?.[1] ?? failure?.detail.split("\n")[0];
  byId("build-message").textContent = failure ? detail : "";
}

const syncing = new Set();
async function syncWithDisk(sources = []) {
  for (const source of sources) {
    const doc = docs.get(source.id);
    if (!doc || !source.hash || saving || syncing.has(source.id)) continue;
    if (source.hash === doc.hash || doc.stale.has(source.hash)) continue;
    if (doc.error || !doc.dirty) {
      syncing.add(source.id);
      try {
        await loadDocument(source.id);
      } finally {
        syncing.delete(source.id);
      }
      if (source.id === active) renderActive({ keepScroll: true });
      if (!docs.get(source.id).error)
        announce(`Reloaded ${files[source.id]} after a change on disk.`);
    } else if (!doc.conflict) {
      doc.conflict = true;
      updateChrome();
    }
  }
}

const events = new EventSource("/__resume-preview/events");
liveUpdates = liveReload(events, {
  canReload: () => !saving && !dirtyDocs().length,
  onBlocked: () =>
    setStatus("The editor was updated. Save or discard your changes to load the new version."),
});
let lastPhase;
events.addEventListener("message", (event) => {
  const state = JSON.parse(event.data);
  updateBuild(state);
  syncWithDisk(state.sources);
  themeChanged(state.theme);
  const htmlReady = state.phase === "downloads" || state.phase === "ready";
  if (htmlReady && lastPhase !== state.phase && lastPhase !== "downloads") loadSavedPreview();
  if (!previewInfo.live && previewOpen && !htmlReady)
    byId("preview-state").textContent = buildLabels[state.phase];
  lastPhase = state.phase;
});
events.addEventListener("error", () => {
  byId("build-status").textContent = "Disconnected";
  byId("build-status").dataset.phase = "failed";
});

await Promise.all([...Object.keys(files).map(loadDocument), loadPreviewInfo()]);
renderActive();
setChangesView(changesView);
const hashSection = location.hash ? document.getElementById(location.hash.slice(1)) : null;
if (hashSection?.classList.contains("data-section")) setSectionCollapsed(hashSection, false);
const hashed = hashSection ? anchors.get(hashSection) : undefined;
if (hashed) followAnchor(hashed);
if (storedPane === "both" && roomForBoth.matches) {
  setChangesOpen(true);
  setPreviewOpen(true);
} else if (storedPane === "preview" || storedPane === "both") setPreviewOpen(true);
else setChangesOpen(storedPane === "open");
const failed = [...docs].filter(([, doc]) => doc.error).map(([id]) => files[id]);
setStatus(
  failed.length ? `Could not load ${failed.join(" and ")}.` : "All changes saved.",
  failed.length ? "error" : undefined,
);
