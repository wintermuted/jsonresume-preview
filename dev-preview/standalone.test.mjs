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

async function runPreview(t, root, args) {
  const child = spawn(process.execPath, args, {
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
  const output = [];
  for await (const line of createInterface({ input: child.stdout })) {
    output.push(line);
    url ??= line.match(/Local:\s+(http:\/\/127\.0\.0\.1:\d+\/)/)?.[1];
    if (line.includes("Preview is up to date.")) {
      assert.ok(url, "the preview should print its URL");
      return { url, output };
    }
  }
  assert.fail("the preview should start and render the resume");
}

test("the CLI serves long-form HTML only at /resume-long.html", { timeout: 15_000 }, async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "jsonresume-preview-test-"));
  const resume = path.join(root, "resume.json");
  await writeFile(resume, '{"basics":{"name":"Alex Example"}}\n');
  const cli = fileURLToPath(new URL("../cli.mjs", import.meta.url));
  const { url } = await runPreview(t, root, [cli, resume]);

  for (const route of ["", "dashboard", "edit", "docs"]) {
    const response = await fetch(new URL(route, url));
    const page = await response.text();
    assert.equal(response.status, 200);
    assert.match(page, /data-theme-select/, route);
    assert.match(page, /github\.com\/wintermuted\/jsonresume-preview/, route);
    assert.match(page, /\/__resume-preview\/ui-theme\.js/, route);
  }
  const html = await fetch(new URL("resume-long.html", url));
  assert.equal(html.status, 200);
  assert.match(await html.text(), /Alex Example/);
  const legacy = await fetch(new URL("long-form.html", url));
  assert.equal(legacy.status, 404);
  await legacy.text();
  const dashboard = await fetch(new URL("__resume-preview/app/dashboard.js", url));
  assert.equal(dashboard.status, 200);
  assert.match(await dashboard.text(), /["`]\/resume-long\.html["`]/);
  const outside = await fetch(
    new URL("__resume-preview/app/..%2F..%2Fdev-preview%2Fui-theme.js", url),
  );
  assert.equal(outside.status, 404);
  await outside.text();
  const editor = await fetch(new URL("__resume-preview/app/editor.js", url));
  assert.equal(editor.status, 200);
  assert.match(await editor.text(), /["`]\/resume-long\.html["`]/);
  const removed = await fetch(new URL("__resume-preview/editor.js", url));
  assert.equal(removed.status, 404);
  await removed.text();
});

const customRenderer = `
  import { mkdir, writeFile } from "node:fs/promises";
  import path from "node:path";
  import { startPreview } from ${JSON.stringify(new URL("../server.mjs", import.meta.url).href)};

  // Capture warnings in order with the ready message.
  console.warn = console.log;
  await startPreview({
    root: process.argv[1],
    watchDirectories: [],
    async renderOutput({ directory, format }) {
      await mkdir(directory, { recursive: true });
      await writeFile(path.join(directory, "long-form.html"), "<h1>Legacy " + format + "</h1>");
      if (process.argv[2] === "both") {
        await writeFile(path.join(directory, "resume-long.html"), "<h1>Current " + format + "</h1>");
      }
    },
  });
`;

test(
  "a legacy renderOutput serves the new URL and warns only once",
  { timeout: 15_000 },
  async (t) => {
    const root = await mkdtemp(path.join(tmpdir(), "jsonresume-preview-test-"));
    const { url, output } = await runPreview(t, root, [
      "--input-type=module",
      "--eval",
      customRenderer,
      root,
    ]);
    const html = await fetch(new URL("resume-long.html?refresh", url));
    assert.equal(html.status, 200);
    assert.match(await html.text(), /<h1>Legacy all<\/h1>/);
    assert.equal((await fetch(new URL("long-form.html", url))).status, 404);
    assert.equal(
      output.filter((line) => /long-form\.html is deprecated.*resume-long\.html/.test(line)).length,
      1,
    );
  },
);

test("the new filename takes precedence over legacy output", { timeout: 15_000 }, async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "jsonresume-preview-test-"));
  const { url, output } = await runPreview(t, root, [
    "--input-type=module",
    "--eval",
    customRenderer,
    root,
    "both",
  ]);
  const html = await fetch(new URL("resume-long.html", url));
  assert.equal(html.status, 200);
  assert.match(await html.text(), /<h1>Current all<\/h1>/);
  assert.ok(output.every((line) => !line.includes("long-form.html is deprecated")));
});
