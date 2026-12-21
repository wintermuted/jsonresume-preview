import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { describeSources } from "./sources.mjs";

async function fixture(files) {
  const root = await mkdtemp(path.join(os.tmpdir(), "cv sources "));
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(
      path.join(root, file),
      typeof content === "string" ? content : JSON.stringify(content),
    );
  }
  return root;
}

test("profile references are matched against resume.json entries", async () => {
  const root = await fixture({
    "resume/source/resume.json": {
      basics: {
        $schema: "https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json",
      },
      work: [{ name: "Acme", position: "Engineer", startDate: "2020-01-01", _pad: 1 }],
      projects: [{ name: "Widget" }],
      extra: true,
    },
    "resume/profiles/general.json": {
      schemaVersion: 1,
      id: "general",
      work: [
        { ref: { name: "Acme", position: "Engineer", startDate: "2020-01-01" } },
        { ref: { name: "Acme", position: "Renamed", startDate: "2020-01-01" } },
      ],
      projects: [{ ref: "Widget" }],
    },
  });
  try {
    const [resume, profile] = await describeSources(root);
    assert.deepEqual(resume.schema, {
      name: "JSON Resume",
      version: "v1.0.0",
      url: "https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json",
    });
    assert.deepEqual(
      resume.sections.find((section) => section.name === "work"),
      { name: "work", type: "list", count: 1, fields: ["name", "position", "startDate", "_pad"] },
    );
    assert.ok(resume.notes.includes("Non-standard sections: extra"));
    assert.ok(resume.notes.includes("Custom underscore fields: _pad"));
    assert.deepEqual(profile.sections.find((section) => section.name === "work").references, {
      resolved: 1,
      total: 2,
    });
    assert.deepEqual(profile.sections.find((section) => section.name === "projects").references, {
      resolved: 1,
      total: 1,
    });
    assert.ok(profile.notes.includes("1 reference does not match exactly one resume.json entry."));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("invalid and missing sources are reported without failing the others", async () => {
  const root = await fixture({ "resume/source/resume.json": "{ not json" });
  try {
    const sources = Object.fromEntries(
      (await describeSources(root)).map((source) => [source.id, source]),
    );
    assert.match(sources.resume.error, /^Invalid JSON: /);
    assert.equal(sources.profile.error, "Not found.");
    assert.equal(sources.profile.sections.length, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
