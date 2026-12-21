import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { readDocument, writeDocument } from "./documents.mjs";
import { describeSources } from "./sources.mjs";

test("standalone mode edits and describes only the selected JSON Resume", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "jsonresume-preview-test-"));
  t.after(() => rm(root, { force: true, recursive: true }));
  const documents = { resume: "my-resume.json" };
  await writeFile(path.join(root, documents.resume), '{"basics":{"name":"Alex"}}\n');
  const { data, hash } = await readDocument(root, "resume", documents);
  data.basics.name = "Sam";
  await writeDocument(root, "resume", data, hash, documents);

  const [source] = await describeSources(root, documents.resume);
  assert.equal(source.path, documents.resume);
  assert.equal(source.schema.name, "JSON Resume");
  assert.deepEqual((await readDocument(root, "resume", documents)).data, data);
  await assert.rejects(readDocument(root, "profile", documents), { status: 404 });
});
