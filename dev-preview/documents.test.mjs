import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, request } from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  handleDocumentsApi,
  previewDocument,
  readDocument,
  serializePreservingFormat,
  writeDocument,
} from "./documents.mjs";

const original = [
  "{",
  '  "work": [',
  "    {",
  '      "id": "a",',
  '      "ref": {"name": "Acme", "startDate": "2020-01-01"},',
  '      "highlights": [',
  '        {"id": "one", "text": "First"}',
  "      ]",
  "    },",
  "    {",
  '      "id": "b",',
  '      "ref": {"name": "Beta", "startDate": "2021-01-01"},',
  '      "highlights": []',
  "    }",
  "  ],",
  '  "keywords": [ "x",  "y" ]   ',
  "}",
  "",
].join("\r\n");

test("format-preserving serializer changes only what was edited", () => {
  const data = JSON.parse(original);
  assert.equal(serializePreservingFormat(original, data), original);

  data.work[1].id = "beta";
  data.work[1].highlights.push({ id: "two", text: "Second" });
  [data.work[0], data.work[1]] = [data.work[1], data.work[0]];
  const output = serializePreservingFormat(original, data);
  assert.deepEqual(JSON.parse(output), data);
  assert.ok(output.includes("\r\n") && !/[^\r]\n/.test(output), "keeps CRLF line endings");
  assert.ok(
    output.includes('      "ref": {"name": "Beta", "startDate": "2021-01-01"},'),
    "keeps inline objects inline",
  );
  assert.ok(
    output.includes('        {"id": "two", "text": "Second"}'),
    "new items follow sibling layout",
  );
  assert.ok(output.includes('"keywords": [ "x",  "y" ]'), "untouched values keep their exact text");
});

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "cv documents "));
  await mkdir(path.join(root, "resume", "source"), { recursive: true });
  await writeFile(path.join(root, "resume", "source", "resume.json"), original);
  return root;
}

test("writes are rejected when the file changed since it was loaded", async () => {
  const root = await fixture();
  try {
    const loaded = await readDocument(root, "resume");
    loaded.data.work[0].id = "changed";
    const saved = await writeDocument(root, "resume", loaded.data, loaded.hash);
    assert.notEqual(saved.hash, loaded.hash);
    assert.match(
      await readFile(path.join(root, "resume", "source", "resume.json"), "utf8"),
      /"id": "changed"/,
    );
    await assert.rejects(writeDocument(root, "resume", loaded.data, loaded.hash), { status: 409 });
    await assert.rejects(readDocument(root, "unknown"), { status: 404 });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("concurrent saves from the same base version cannot overwrite each other", async () => {
  const root = await fixture();
  try {
    const loaded = await readDocument(root, "resume");
    const edit = (id) => ({
      ...structuredClone(loaded.data),
      work: loaded.data.work.map((job, index) => (index ? job : { ...job, id })),
    });
    const results = await Promise.allSettled([
      writeDocument(root, "resume", edit("first-tab"), loaded.hash),
      writeDocument(root, "resume", edit("second-tab"), loaded.hash),
    ]);
    assert.deepEqual(results.map((result) => result.status).sort(), ["fulfilled", "rejected"]);
    assert.equal(results.find((result) => result.status === "rejected").reason.status, 409);
    const winner = results.find((result) => result.status === "fulfilled").value;
    const onDisk = await readDocument(root, "resume");
    assert.equal(onDisk.hash, winner.hash);
    assert.match(onDisk.data.work[0].id, /^(first|second)-tab$/);
    await writeDocument(root, "resume", edit("later"), winner.hash);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("previews show exactly the lines a save would change without writing", async () => {
  const root = await fixture();
  const file = path.join(root, "resume", "source", "resume.json");
  try {
    const { data } = await readDocument(root, "resume");
    assert.deepEqual((await previewDocument(root, "resume", data)).hunks, []);

    data.work[1].id = "beta";
    data.work[1].highlights.push({ id: "two", text: "Second" });
    const preview = await previewDocument(root, "resume", data);
    const changed = preview.lines.filter((line) => line.type !== "context");
    assert.deepEqual(
      changed.map((line) => `${line.type === "add" ? "+" : "-"}${line.text}`),
      [
        '-      "id": "b",',
        '+      "id": "beta",',
        '-      "highlights": []',
        '+      "highlights": [{"id": "two", "text": "Second"}]',
        '-  "keywords": [ "x",  "y" ]   ',
        '+  "keywords": [ "x",  "y" ]',
      ],
      "includes the incidental trailing-whitespace cleanup a save would make",
    );
    assert.equal(preview.added, 3);
    assert.equal(preview.removed, 3);
    assert.equal(await readFile(file, "utf8"), original, "previewing never writes");

    await writeDocument(root, "resume", data, preview.hash);
    assert.deepEqual(
      (await previewDocument(root, "resume", data)).hunks,
      [],
      "nothing is left to save afterwards",
    );
    await assert.rejects(previewDocument(root, "resume", []), { status: 400 });
    await assert.rejects(previewDocument(root, "unknown", data), { status: 404 });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("the API only accepts same-origin loopback JSON writes", async () => {
  const root = await fixture();
  const server = createServer((request, response) => {
    handleDocumentsApi(root, "/p", request, response).then((handled) => {
      if (!handled) response.writeHead(404).end();
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(undefined)));
  const { port } = /** @type {import("node:net").AddressInfo} */ (server.address());
  const base = `http://127.0.0.1:${port}`;
  const url = `${base}/p/api/documents/resume`;
  try {
    const { data, hash } = await (await fetch(url)).json();
    const body = JSON.stringify({ data, baseHash: hash });
    const put = (headers) => fetch(url, { method: "PUT", headers, body });
    assert.equal(
      (await put({ "Content-Type": "application/json", Origin: "https://example.com" })).status,
      403,
    );
    assert.equal((await put({ "Content-Type": "text/plain", Origin: base })).status, 415);
    const rebound = await new Promise((resolve, reject) => {
      request(url, { headers: { Host: "attacker.test" } }, (response) => {
        response.resume();
        resolve(response.statusCode);
      })
        .on("error", reject)
        .end();
    });
    assert.equal(rebound, 403);
    const diffUrl = `${url}/diff`;
    const diff = (headers, method = "POST") =>
      fetch(diffUrl, {
        method,
        headers,
        body: method === "POST" ? JSON.stringify({ data }) : undefined,
      });
    assert.equal(
      (await diff({ "Content-Type": "application/json", Origin: "https://example.com" })).status,
      403,
    );
    assert.equal((await diff({ "Content-Type": "text/plain", Origin: base })).status, 415);
    assert.equal((await diff({}, "GET")).status, 405);
    const previewed = await diff({ "Content-Type": "application/json", Origin: base });
    assert.equal(previewed.status, 200);
    assert.deepEqual((await previewed.json()).hunks, []);
    assert.equal((await put({ "Content-Type": "application/json", Origin: base })).status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  }
});
