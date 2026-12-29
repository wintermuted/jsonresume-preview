import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { diffLines } from "./diff.mjs";
import { parseWithSpans } from "./json-spans.mjs";

/** @type {Partial<Record<"resume" | "profile", string>>} */
export const editableDocuments = {
  resume: "resume/source/resume.json",
  profile: "resume/profiles/general.json",
};

const maxBodyBytes = 5 * 1024 * 1024;
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function reindent(raw, from, to) {
  if (from === to || !raw.includes("\n")) return raw;
  return raw
    .split("\n")
    .map((line, index) => (index && line.startsWith(from) ? to + line.slice(from.length) : line))
    .join("\n");
}

function matchArrayChildren(values, originals) {
  const matches = Array.from({ length: values.length });
  const used = new Set();
  const take = (index, originalIndex) => {
    matches[index] = originals[originalIndex];
    used.add(originalIndex);
  };
  const json = values.map((value) => JSON.stringify(value));
  json.forEach((text, index) => {
    if (originals[index]?.json === text) take(index, index);
  });
  json.forEach((text, index) => {
    if (matches[index]) return;
    const found = originals.findIndex(
      (original, originalIndex) => !used.has(originalIndex) && original.json === text,
    );
    if (found !== -1) take(index, found);
  });
  const kind = (value) =>
    Array.isArray(value) ? "array" : value && typeof value === "object" ? "object" : "primitive";
  values.forEach((value, index) => {
    if (matches[index]) return;
    // Borrow layout from an original sibling of the same kind; values are still emitted from the new data.
    matches[index] =
      originals.find(
        (original, originalIndex) => originalIndex === index && original.type === kind(value),
      ) ??
      originals
        .filter((original) => original.type === kind(value))
        .sort((a, b) => b.raw.length - a.raw.length)[0];
  });
  return matches;
}

function emit(value, original, indent, unit, inlineHint) {
  if (original && original.json === JSON.stringify(value))
    return reindent(original.raw, original.lineIndent, indent);
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  const isArray = Array.isArray(value);
  const usable = original?.type === (isArray ? "array" : "object") ? original : undefined;
  const entries = isArray ? value.map((item, index) => [index, item]) : Object.entries(value);
  const [open, close] = isArray ? ["[", "]"] : ["{", "}"];
  if (!entries.length) return open + close;
  const inline = usable ? !usable.raw.includes("\n") : inlineHint;
  const children = isArray
    ? matchArrayChildren(value, usable?.children ?? [])
    : entries.map(([key]) => usable?.children.get(key));
  const childIndent = indent + unit;
  const parts = entries.map(([key, item], index) => {
    const prefix = isArray ? "" : `${JSON.stringify(key)}: `;
    const child = children[index];
    const childInline = inline || (child ? !child.raw.includes("\n") : false);
    return prefix + emit(item, child, childIndent, unit, childInline);
  });
  if (inline) return `${open}${parts.join(", ")}${close}`;
  return `${open}\n${parts.map((part) => childIndent + part).join(",\n")}\n${indent}${close}`;
}

export function serializePreservingFormat(originalText, data) {
  const crlf = originalText.includes("\r\n");
  const text = originalText.replace(/\r\n/g, "\n");
  let output;
  try {
    const root = parseWithSpans(text);
    const firstChild =
      root.type === "object" ? root.children.values().next().value : root.children?.[0];
    const unit = firstChild?.lineIndent || "  ";
    output = text.slice(0, root.start) + emit(data, root, "", unit, false) + text.slice(root.end);
    if (JSON.stringify(JSON.parse(output)) !== JSON.stringify(data))
      throw new Error("Format-preserving output did not round-trip.");
  } catch {
    output = `${JSON.stringify(data, null, 2)}\n`;
  }
  return crlf ? output.replace(/\n/g, "\r\n") : output;
}

function documentFile(root, id, files) {
  if (!Object.hasOwn(files, id)) throw new HttpError(404, "Unknown document.");
  const relative = files[id];
  return { relative, file: path.resolve(root, relative) };
}

export async function readDocument(root, id, files = editableDocuments) {
  const { relative, file } = documentFile(root, id, files);
  const text = await readFile(file, "utf8");
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new HttpError(422, `${relative} is not valid JSON: ${error.message}`);
  }
  return { id, path: relative, hash: sha256(text), data };
}

const writeQueues = new Map();

// Saves to one file run one at a time, so a second save checks its base hash against the first save's result.
function serialized(key, task) {
  const run = (writeQueues.get(key) ?? Promise.resolve()).then(task);
  const tail = run.catch(() => {});
  writeQueues.set(key, tail);
  tail.then(() => writeQueues.get(key) === tail && writeQueues.delete(key));
  return run;
}

export async function writeDocument(root, id, data, baseHash, files = editableDocuments) {
  const { relative, file } = documentFile(root, id, files);
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new HttpError(400, "Document data must be a JSON object.");
  return serialized(file, async () => {
    const text = await readFile(file, "utf8");
    if (sha256(text) !== baseHash)
      throw new HttpError(409, `${relative} changed on disk since it was loaded.`);
    const output = serializePreservingFormat(text, data);
    if (output !== text) await writeFile(file, output, "utf8");
    return { id, path: relative, hash: sha256(output) };
  });
}

// Diffs the file on disk against what writeDocument would write, without writing anything.
export async function previewDocument(root, id, data, files = editableDocuments) {
  const { relative, file } = documentFile(root, id, files);
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new HttpError(400, "Document data must be a JSON object.");
  const text = await readFile(file, "utf8");
  return {
    id,
    path: relative,
    hash: sha256(text),
    ...diffLines(text, serializePreservingFormat(text, data)),
  };
}

export async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBodyBytes) throw new HttpError(413, "Request body is too large.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Request body must be JSON.");
  }
}

export function send(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}

// Only same-origin loopback requests may read or write files. This blocks other websites and DNS rebinding.
export function assertLocalRequest(request) {
  const port = request.socket.localPort;
  const host = request.headers.host;
  if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(host))
    throw new HttpError(403, "Unexpected host.");
  if (request.method !== "GET") {
    if (request.headers.origin !== `http://${host}`)
      throw new HttpError(403, "Cross-origin writes are not allowed.");
    if (!request.headers["content-type"]?.startsWith("application/json"))
      throw new HttpError(415, "Use application/json.");
  }
}

export async function handleDocumentsApi(root, prefix, request, response, files) {
  const pathname = request.url.split("?", 1)[0];
  const match = pathname.match(new RegExp(`^${prefix}/api/documents/([a-z]+)(/diff)?$`));
  if (!match) return false;
  try {
    assertLocalRequest(request);
    const [, id, diff] = match;
    if (diff) {
      if (request.method !== "POST") throw new HttpError(405, "Method not allowed.");
      send(response, 200, await previewDocument(root, id, (await readBody(request)).data, files));
    } else if (request.method === "GET") send(response, 200, await readDocument(root, id, files));
    else if (request.method === "PUT") {
      const body = await readBody(request);
      send(response, 200, await writeDocument(root, id, body.data, body.baseHash, files));
    } else throw new HttpError(405, "Method not allowed.");
  } catch (error) {
    send(response, error.status ?? 500, {
      error: error.status ? error.message : `Unexpected error: ${error.message}`,
    });
  }
  return true;
}
