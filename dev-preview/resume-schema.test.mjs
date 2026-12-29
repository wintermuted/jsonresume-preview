import assert from "node:assert/strict";
import test from "node:test";
import { insertInOrder, resumeSections } from "./resume-schema.mjs";

test("insertInOrder places a section after the sections that precede it in the schema", () => {
  const resume = { $schema: "x", basics: {}, work: [], skills: [] };
  const same = insertInOrder(resume, "education", []);
  assert.equal(same, resume);
  assert.deepEqual(Object.keys(resume), ["$schema", "basics", "work", "education", "skills"]);
});

test("insertInOrder keeps unknown keys where they are and appends sections that come last", () => {
  const resume = { basics: {}, custom: true, work: [] };
  insertInOrder(resume, "meta", {});
  insertInOrder(resume, "volunteer", []);
  assert.deepEqual(Object.keys(resume), ["basics", "custom", "work", "volunteer", "meta"]);
});

test("insertInOrder doesn't treat a __proto__ key as a prototype", () => {
  const resume = JSON.parse('{"__proto__": {"polluted": true}, "work": []}');
  insertInOrder(resume, "basics", {});
  assert.deepEqual(Object.keys(resume), ["__proto__", "basics", "work"]);
  assert.equal(Object.getPrototypeOf(resume), Object.prototype);
});

test("each new section gets fresh values", () => {
  const work = resumeSections.find(({ key }) => key === "work");
  const first = work.value();
  first[0].highlights.push("changed");
  assert.deepEqual(work.value()[0].highlights, []);
});
