// Pure helpers for the editor: labels, templates for new entries, pruning, and diff marking.

export type Json = unknown;
export type JsonObject = Record<string, unknown>;
export type Container = JsonObject | unknown[];
export type Key = string | number;
export type Path = Key[];

export const isObject = (value: unknown): value is JsonObject =>
  value !== null && typeof value === "object" && !Array.isArray(value);
export const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;
export const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
export const sectionIdFor = (key: Key) => `section-${String(key).replace(/[^\w-]/g, "")}`;

/** Entries the reader has opened, kept across re-renders by object identity. */
export const expanded = new WeakSet<object>();
/** Objects created from a template, with the keys that started blank. */
export const templated = new WeakMap<object, Set<string>>();

const acronyms: Record<string, string> = { url: "URL", id: "ID" };
export function humanize(key: Key): string {
  if (typeof key !== "string" || /^[_$]/.test(key)) return String(key);
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[\s_-]+/)
    .map((word) => word.toLowerCase());
  return words.map((word, index) => acronyms[word] ?? (index ? word : capitalize(word))).join(" ");
}

const singulars: Record<string, string> = {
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
export function singular(key: Key): string {
  if (typeof key === "string" && Object.hasOwn(singulars, key)) return singulars[key];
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
export const longListKeys = new Set(["highlights", "limitations"]);

export function isLong(key: Key, value: unknown, override?: boolean): boolean {
  if (override !== undefined) return override;
  return (
    typeof value === "string" &&
    (longKeys.has(String(key)) || value.length > 80 || value.includes("\n"))
  );
}

// Fields reflect the file as-is: warnings explain problems without blocking a save.
export function fieldProblems(key: Key, value: unknown): string[] {
  const problems: string[] = [];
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

export function itemTitle(item: JsonObject): { title: string | undefined; meta: string } {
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
  const meta: string[] = [];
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

/** The side navigation's label for each entry of a list; entries that share a name get a qualifier. */
export function navEntries(key: Key, list: unknown[]) {
  const label = capitalize(singular(key));
  const summaries = list.map((entry, index) => {
    const summary = isObject(entry) ? itemTitle(entry) : { title: undefined, meta: "" };
    return { title: summary.title ?? `${label} ${index + 1}`, meta: summary.meta };
  });
  return list.flatMap((entry, index) => {
    if (!isObject(entry)) return [];
    const { title, meta } = summaries[index];
    const twin = summaries.some((other, at) => at !== index && other.title === title);
    const qualifier = twin ? meta.split(" · ")[0] : "";
    return [
      {
        index,
        text: qualifier ? `${title} · ${qualifier}` : title,
        tooltip: meta ? `${title}: ${meta}` : title,
      },
    ];
  });
}

export function collectSamples(value: unknown, key: Key, samples: unknown[] = []): unknown[] {
  if (Array.isArray(value)) value.forEach((item) => collectSamples(item, key, samples));
  else if (isObject(value)) {
    for (const [name, child] of Object.entries(value)) {
      if (name === key && Array.isArray(child)) samples.push(...child);
      collectSamples(child, key, samples);
    }
  }
  return samples;
}

// Remembers what each list's entries looked like when the file was loaded, so a list emptied in the
// editor can still grow entries of the same shape.
export function rememberShapes(value: unknown, found = new Map<string, unknown[]>()) {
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

export function templateObject(objects: JsonObject[]): JsonObject {
  const result: JsonObject = {};
  const blanks = new Set<string>();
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

/** A blank entry shaped like the samples: the list's own entries, or ones found elsewhere. */
export function newItem(samples: unknown[]): unknown {
  const objects = samples.filter(isObject);
  if (objects.length) return templateObject(objects);
  return samples.some((sample) => typeof sample === "number") ? 0 : "";
}

// Empty fields, lists and groups that came from a template, and were never filled in, aren't saved.
const isBlank = (value: unknown) =>
  (typeof value === "string" && !value.trim()) ||
  (Array.isArray(value) && !value.length) ||
  (isObject(value) && !Object.keys(value).length);

export function prune(value: unknown, stats: { removed: number }) {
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

// Same pruning as prune(), applied to a copy so the panes can show what a save would write.
export function prunedCopy(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      const copy = prunedCopy(item);
      const blankText = typeof copy === "string" && !copy.trim();
      const blankTemplate =
        isObject(item) && templated.has(item) && !Object.keys(copy as JsonObject).length;
      return blankText || blankTemplate ? [] : [copy];
    });
  }
  if (isObject(value)) {
    const blanks = templated.get(value);
    return Object.fromEntries(
      Object.entries(value)
        .map(([key, child]) => [key, prunedCopy(child)] as const)
        .filter(([key, child]) => !(blanks?.has(key) && isBlank(child))),
    );
  }
  return value;
}

export function pathOf(root: unknown, target: unknown, path: Path = []): Path | null {
  if (root === target) return path;
  if (root === null || typeof root !== "object") return null;
  for (const [step, child] of Object.entries(root)) {
    const found = pathOf(child, target, [...path, Array.isArray(root) ? Number(step) : step]);
    if (found) return found;
  }
  return null;
}

export function formatPath(path: Path): string {
  return path.reduce<string>(
    (name, step) =>
      typeof step === "number" ? `${name}[${step}]` : name ? `${name}.${step}` : step,
    "",
  );
}

export const describeRange = (range: { startLine: number; endLine: number }) =>
  range.startLine === range.endLine
    ? `line ${range.startLine}`
    : `lines ${range.startLine}-${range.endLine}`;

export interface DiffLine {
  type: "context" | "add" | "del";
  text: string;
  oldNumber?: number;
  newNumber?: number;
}
export interface Hunk {
  from: number;
  to: number;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
}
export interface DiffResult {
  path: string;
  added: number;
  removed: number;
  lines: DiffLine[];
  hunks: Hunk[];
}
export interface Span {
  start: number;
  end: number;
}

// Marks the part of a removed/added line pair that differs, so one edited sentence stands out.
export function changedSpan(oldText: string, newText: string): Span | undefined {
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

// Pairs a run of removed lines with an equally long run of added lines and marks what differs
// within each pair.
export function pairedSpans(lines: DiffLine[]): Map<DiffLine, Span> {
  const spans = new Map<DiffLine, Span>();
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
