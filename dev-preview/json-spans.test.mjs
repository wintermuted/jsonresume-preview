import assert from "node:assert/strict";
import test from "node:test";
import { indexJson } from "./json-spans.mjs";

const text = [
  "{",
  '  "basics": {',
  '    "name": "A",',
  '    "tags": ["x", "y"]',
  "  },",
  '  "work": [',
  "    {",
  '      "id": "a",',
  '      "ref": {"name": "Acme"}',
  "    },",
  "    {",
  '      "id": "b"',
  "    }",
  "  ]",
  "}",
  "",
].join("\n");

test("paths resolve to the lines the value occupies", () => {
  const index = indexJson(text);
  const lines = (path) => {
    const range = index.find(path);
    return range && [range.startLine, range.endLine];
  };
  assert.deepEqual(lines([]), [1, 15]);
  assert.deepEqual(
    lines(["basics"]),
    [2, 5],
    "an object starts at its key and ends at its closing brace",
  );
  assert.deepEqual(lines(["basics", "name"]), [3, 3]);
  assert.deepEqual(lines(["basics", "tags", 1]), [4, 4], "items of an inline array share its line");
  assert.deepEqual(lines(["work"]), [6, 14]);
  assert.deepEqual(lines(["work", 1]), [11, 13], "array items span their braces");
  assert.deepEqual(
    lines(["work", 0, "ref", "name"]),
    [9, 9],
    "fields of an inline object share its line",
  );
});

test("paths that do not exist resolve to null", () => {
  const index = indexJson(text);
  for (const path of [["nope"], ["work", 5], ["basics", "name", "deeper"]])
    assert.equal(index.find(path), null);
});
