// The sections of the JSON Resume schema (https://jsonresume.org/schema), in the schema's order,
// with the fields a new entry starts with. Lists of plain strings, such as highlights, need none.
const entry = (...fields) => Object.fromEntries(fields.map((field) => [field, ""]));
const dated = ["startDate", "endDate"];

/** @type {Record<string, Record<string, unknown>>} */
export const resumeItems = {
  profiles: entry("network", "username", "url"),
  work: { ...entry("name", "position", "url", ...dated, "summary"), highlights: [] },
  volunteer: { ...entry("organization", "position", "url", ...dated, "summary"), highlights: [] },
  education: {
    ...entry("institution", "url", "area", "studyType", ...dated, "score"),
    courses: [],
  },
  awards: entry("title", "date", "awarder", "summary"),
  certificates: entry("name", "date", "issuer", "url"),
  publications: entry("name", "publisher", "releaseDate", "url", "summary"),
  skills: { ...entry("name", "level"), keywords: [] },
  languages: entry("language", "fluency"),
  interests: { ...entry("name"), keywords: [] },
  references: entry("name", "reference"),
  projects: {
    ...entry("name", "description", ...dated, "url", "entity", "type"),
    highlights: [],
    keywords: [],
    roles: [],
  },
};

/** @type {{ key: string, value: () => unknown }[]} */
export const resumeSections = [
  {
    key: "basics",
    value: () => ({
      ...entry("name", "label", "image", "email", "phone", "url", "summary"),
      location: entry("address", "postalCode", "city", "countryCode", "region"),
      profiles: [],
    }),
  },
  ...[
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
  ].map((key) => ({ key, value: () => [structuredClone(resumeItems[key])] })),
  { key: "meta", value: () => entry("canonical", "version", "lastModified") },
];

// Adds a key in the schema's order, after the keys that come before it, keeping the object itself.
export function insertInOrder(object, key, value, order = resumeSections.map(({ key }) => key)) {
  const rank = order.indexOf(key);
  const entries = Object.entries(object);
  const at = entries.findIndex(([existing]) => order.indexOf(existing) > rank);
  entries.splice(at === -1 ? entries.length : at, 0, [key, value]);
  for (const existing of Object.keys(object)) delete object[existing];
  for (const [name, child] of entries) {
    Object.defineProperty(object, name, {
      value: child,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return object;
}
