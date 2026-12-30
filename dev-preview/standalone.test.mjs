import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import test from "node:test";
import { fileURLToPath } from "node:url";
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

test("the CLI serves long-form HTML only at /resume-long.html", { timeout: 15_000 }, async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "jsonresume-preview-test-"));
  const resume = path.join(root, "resume.json");
  await writeFile(resume, '{"basics":{"name":"Alex Example"}}\n');
  const cli = fileURLToPath(new URL("../cli.mjs", import.meta.url));
  const child = spawn(process.execPath, [cli, resume], {
    env: { ...process.env, TEMP: root, TMP: root, TMPDIR: root },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const closed = once(child, "close");
  t.after(async () => {
    child.kill();
    try {
      await closed;
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  let url;
  let ready = false;
  for await (const line of createInterface({ input: child.stdout })) {
    url ??= line.match(/Local:\s+(http:\/\/127\.0\.0\.1:\d+\/)/)?.[1];
    if (line.includes("Preview is up to date.")) {
      ready = true;
      break;
    }
  }
  assert.ok(url && ready, "the CLI should start and render the resume");

  const html = await fetch(new URL("resume-long.html", url));
  assert.equal(html.status, 200);
  assert.match(await html.text(), /Alex Example/);
  const legacy = await fetch(new URL("long-form.html", url));
  assert.equal(legacy.status, 404);
  await legacy.text();
  const dashboard = await fetch(url);
  assert.match(await dashboard.text(), /href="\/resume-long\.html"/);
  const editor = await fetch(new URL("__resume-preview/editor.js", url));
  assert.match(await editor.text(), /fetch\("\/resume-long\.html"/);
});
