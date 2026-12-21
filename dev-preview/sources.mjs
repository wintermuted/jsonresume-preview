import { createHash } from "node:crypto";
import { lstat, readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const jsonResumeSections = new Set([
  "basics",
  "work",
  "volunteer",
  "education",
  "awards",
  "certificates",
  "publications",
  "skills",
  "languages",
  "interests",
  "references",
  "projects",
  "meta",
]);

const definitions = [
  {
    id: "resume",
    path: "resume/source/resume.json",
    outputs: ["long-form", "short-form"],
    role: "Canonical career record. The long-form resume renders it directly; the short-form resume selects from it.",
    describe: describeResume,
  },
  {
    id: "profile",
    path: "resume/profiles/general.json",
    outputs: ["short-form"],
    role: "Reviewed copy and selections for the short-form resume. Entries reference resume.json.",
    describe: describeProfile,
  },
  {
    id: "print-css",
    path: "resume/templates/application-print.css",
    outputs: ["short-form"],
    role: "Print styling added to the short-form resume.",
    describe: describeCss,
  },
  {
    id: "assets",
    path: "assets",
    outputs: ["long-form"],
    role: "Images and diagrams packaged beside the long-form resume.",
    describe: describeAssets,
  },
  {
    id: "theme",
    path: "node_modules/jsonresume-theme-wintermuted",
    outputs: ["long-form", "short-form"],
    role: "Theme package that renders both resumes to HTML.",
    describe: describeTheme,
  },
];

function summarize(name, value) {
  if (Array.isArray(value)) {
    const fields = value.flatMap((item) =>
      item && typeof item === "object" && !Array.isArray(item) ? Object.keys(item) : [],
    );
    return { name, type: "list", count: value.length, fields: [...new Set(fields)] };
  }
  if (value && typeof value === "object")
    return { name, type: "object", fields: Object.keys(value) };
  return { name, type: typeof value, fields: [] };
}

async function readJson(file, entry) {
  const text = await readFile(file, "utf8");
  if (entry) entry.hash = createHash("sha256").update(text).digest("hex");
  return JSON.parse(text);
}

async function describeResume(file, context, entry) {
  const data = await readJson(file, entry);
  context.resume = data;
  const url = typeof data.basics?.$schema === "string" ? data.basics.$schema : undefined;
  entry.schema = { name: "JSON Resume", version: url?.match(/\/(v\d+(?:\.\d+)*)\//)?.[1], url };
  entry.sections = Object.entries(data).map(([name, value]) => summarize(name, value));
  const custom = Object.keys(data).filter((key) => !jsonResumeSections.has(key));
  const underscored = [
    ...new Set(
      entry.sections.flatMap((section) => section.fields.filter((field) => field.startsWith("_"))),
    ),
  ];
  if (custom.length) entry.notes.push(`Non-standard sections: ${custom.join(", ")}`);
  if (underscored.length) entry.notes.push(`Custom underscore fields: ${underscored.join(", ")}`);
  const hidden = data.meta?.hiddenSections;
  if (Array.isArray(hidden) && hidden.length)
    entry.notes.push(`Hidden by the theme: ${hidden.join(", ")}`);
}

const references = {
  work: { source: "work", selector: (item) => item.ref },
  projects: {
    source: "projects",
    selector: (item) => (typeof item.ref === "string" ? { name: item.ref } : undefined),
  },
  education: { source: "education", selector: (item) => item },
};

async function describeProfile(file, context, entry) {
  const data = await readJson(file, entry);
  entry.schema = {
    name: "Reviewed profile",
    version: data.schemaVersion === undefined ? undefined : `v${data.schemaVersion}`,
    validator: "resume/tools/public-profile.mjs",
  };
  entry.sections = Object.entries(data)
    .filter(([name]) => !["schemaVersion", "id", "review"].includes(name))
    .map(([name, value]) => summarize(name, value));
  for (const section of entry.sections) {
    const reference = references[section.name];
    const targets = context.resume?.[reference?.source];
    if (!reference || !Array.isArray(data[section.name]) || !Array.isArray(targets)) continue;
    const resolved = data[section.name].filter((item) => {
      const selector = item && typeof item === "object" ? reference.selector(item) : undefined;
      if (!selector || typeof selector !== "object") return false;
      const matches = targets.filter((target) =>
        Object.entries(selector).every(([key, value]) => target?.[key] === value),
      );
      return matches.length === 1;
    }).length;
    section.references = { resolved, total: data[section.name].length };
  }
  const unresolved = entry.sections.reduce(
    (sum, section) =>
      sum + (section.references ? section.references.total - section.references.resolved : 0),
    0,
  );
  if (unresolved)
    entry.notes.push(
      `${unresolved} ${unresolved === 1 ? "reference does" : "references do"} not match exactly one resume.json entry.`,
    );
  if (typeof data.id === "string") entry.notes.push(`Profile id: ${data.id}`);
  if (typeof data.review?.basis === "string")
    entry.notes.push(`Review basis: ${data.review.basis}`);
  if (Array.isArray(data.review?.limitations))
    entry.notes.push(`Review limitations: ${data.review.limitations.length}`);
}

async function describeCss(file, _context, entry) {
  const css = await readFile(file, "utf8");
  entry.schema = { name: "CSS" };
  entry.notes.push(`${css.split(/\r?\n/).length} lines`);
  const atRules = [
    ...new Set(css.match(/@(?:page|media [^{]+)/g)?.map((rule) => rule.trim()) ?? []),
  ];
  if (atRules.length) entry.notes.push(`At-rules: ${atRules.join(", ")}`);
}

async function describeAssets(directory, _context, entry) {
  const files = (await readdir(directory, { recursive: true, withFileTypes: true })).filter(
    (item) => item.isFile(),
  );
  const folders = new Map();
  let size = 0;
  let modified = 0;
  for (const item of files) {
    const file = path.join(item.parentPath, item.name);
    const details = await stat(file);
    size += details.size;
    modified = Math.max(modified, details.mtimeMs);
    const folder = path.relative(directory, item.parentPath).split(path.sep)[0] || ".";
    folders.set(folder, (folders.get(folder) ?? 0) + 1);
  }
  entry.schema = { name: "Directory" };
  entry.size = size;
  if (modified) entry.modified = new Date(modified).toISOString();
  entry.sections = [...folders]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, count]) => ({ name, type: "folder", count, fields: [] }));
  entry.notes.push(`${files.length} files`);
}

async function describeTheme(directory, context, entry) {
  const pkg = await readJson(path.join(directory, "package.json"));
  const root = await readJson(path.join(context.root, "package.json"));
  const spec = root.dependencies?.[pkg.name];
  entry.schema = { name: "npm package", version: pkg.version };
  delete entry.modified;
  if ((await lstat(directory)).isSymbolicLink())
    entry.notes.push("Linked to a local checkout (npm run theme:link-local).");
  else if (typeof spec === "string" && spec.includes("#"))
    entry.notes.push(`Pinned to GitHub commit ${spec.split("#").pop().slice(0, 7)}`);
  else if (spec) entry.notes.push(`Dependency: ${spec}`);
  entry.notes.push("Restart the dev server after updating the theme.");
}

export async function describeSources(root, resumePath) {
  const context = { root };
  const sources = [];
  const inputs =
    resumePath === undefined
      ? definitions
      : [
          {
            id: "resume",
            path: resumePath,
            outputs: ["long-form"],
            role: "JSON Resume document used by the live preview.",
            describe: describeResume,
          },
        ];
  for (const definition of inputs) {
    const file = path.resolve(root, definition.path);
    const entry = {
      id: definition.id,
      name: path.basename(definition.path),
      path: definition.path,
      role: definition.role,
      outputs: definition.outputs,
      sections: [],
      notes: [],
    };
    try {
      const details = await stat(file);
      entry.modified = details.mtime.toISOString();
      if (details.isFile()) entry.size = details.size;
      await definition.describe(file, context, entry);
    } catch (error) {
      entry.error =
        error.code === "ENOENT"
          ? "Not found."
          : error instanceof SyntaxError
            ? `Invalid JSON: ${error.message}`
            : error.message;
    }
    sources.push(entry);
  }
  return sources;
}
