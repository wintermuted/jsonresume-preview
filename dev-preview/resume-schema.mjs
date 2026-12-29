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

const circle = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`;

// Stroked 24 x 24 icons for each section; other keys get a generic list icon.
/** @type {Record<string, string[]>} */
const sectionIcons = {
  basics: ["M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2", circle(12, 7, 4)],
  work: [
    "M4 7h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z",
    "M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M2 13h20",
  ],
  volunteer: [
    "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z",
  ],
  education: ["M22 10 12 5 2 10l10 5 10-5z", "M6 12v5c3 3 9 3 12 0v-5M22 10v6"],
  awards: [circle(12, 8, 6), "M8.2 13.9 7 23l5-3 5 3-1.2-9.1"],
  certificates: [
    "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z",
    "M14 2v6h6M9 15l2 2 4-4",
  ],
  publications: [
    "M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z",
    "M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z",
  ],
  skills: ["M13 2 3 14h9l-1 8 10-12h-9l1-8z"],
  languages: [
    circle(12, 12, 10),
    "M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z",
  ],
  interests: [
    "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z",
  ],
  references: ["M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z", "M8 9h8M8 13h5"],
  projects: ["M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"],
  meta: [circle(12, 12, 10), "M12 16v-4M12 8h.01"],
};
const otherSection = ["M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"];

export function sectionIcon(key) {
  return Object.hasOwn(sectionIcons, key) ? sectionIcons[key] : otherSection;
}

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
