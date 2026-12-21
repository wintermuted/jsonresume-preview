import assert from "node:assert/strict";
import test from "node:test";
import { diffLines, lineEdits } from "./diff.mjs";

const lines = (count, edit = {}) =>
  Array.from({ length: count }, (_, index) => edit[index] ?? `line ${index + 1}`).join("\n") + "\n";

test("a single edit yields one hunk with context and correct line numbers", () => {
  const result = diffLines(lines(20), lines(20, { 9: "changed" }));
  assert.equal(result.added, 1);
  assert.equal(result.removed, 1);
  assert.equal(result.lines.length, 21, "includes every line of both files");
  assert.equal(result.hunks.length, 1);
  const [hunk] = result.hunks;
  assert.deepEqual([hunk.oldStart, hunk.oldLines, hunk.newStart, hunk.newLines], [7, 7, 7, 7]);
  const hunkLines = result.lines.slice(hunk.from, hunk.to);
  assert.deepEqual(
    hunkLines.map((line) => line.type),
    ["context", "context", "context", "del", "add", "context", "context", "context"],
  );
  assert.deepEqual(
    hunkLines.find((line) => line.type === "del"),
    { type: "del", text: "line 10", oldNumber: 10 },
  );
  assert.deepEqual(
    hunkLines.find((line) => line.type === "add"),
    { type: "add", text: "changed", newNumber: 10 },
  );
});

test("nearby edits merge into one hunk and distant edits stay separate", () => {
  assert.equal(diffLines(lines(40), lines(40, { 5: "a", 10: "b" })).hunks.length, 1);
  const apart = diffLines(lines(40), lines(40, { 5: "a", 30: "b" }));
  assert.equal(apart.hunks.length, 2);
  assert.deepEqual(
    apart.hunks.map((hunk) => hunk.oldStart),
    [3, 28],
  );
});

test("insertions and removals shift the new line numbers", () => {
  const after = lines(10)
    .replace("line 3\n", "line 3\ninserted a\ninserted b\n")
    .replace("line 8\n", "");
  const result = diffLines(lines(10), after);
  assert.equal(result.added, 2);
  assert.equal(result.removed, 1);
  assert.deepEqual(
    result.lines.filter((line) => line.type === "add").map((line) => line.newNumber),
    [4, 5],
  );
  assert.equal(result.lines.find((line) => line.type === "del").oldNumber, 8);
});

test("identical text, including different line endings, has no changes but still lists every line", () => {
  const result = diffLines("a\r\nb\r\n", "a\nb\n");
  assert.deepEqual([result.added, result.removed, result.hunks], [0, 0, []]);
  assert.deepEqual(
    result.lines.map((line) => [line.type, line.text, line.newNumber]),
    [
      ["context", "a", 1],
      ["context", "b", 2],
    ],
  );
});

test("edit scripts rebuild both files and are minimal", () => {
  let seed = 7;
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const alphabet = ["a", "b", "c", "d"];
  const randomText = () =>
    Array.from(
      { length: Math.floor(random() * 12) },
      () => alphabet[Math.floor(random() * alphabet.length)],
    ).join("\n");
  const lcs = (a, b) => {
    const table = Array.from({ length: a.length + 1 }, () =>
      Array.from({ length: b.length + 1 }, () => 0),
    );
    for (let i = a.length - 1; i >= 0; i--) {
      for (let j = b.length - 1; j >= 0; j--)
        table[i][j] =
          a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
    return table[0][0];
  };
  for (let round = 0; round < 300; round++) {
    const before = randomText();
    const after = randomText();
    const edits = lineEdits(before, after);
    const split = (text) => (text ? text.split("\n") : []);
    assert.deepEqual(
      edits.filter((edit) => edit.type !== "add").map((edit) => edit.text),
      split(before),
    );
    assert.deepEqual(
      edits.filter((edit) => edit.type !== "del").map((edit) => edit.text),
      split(after),
    );
    const common = edits.filter((edit) => edit.type === "context").length;
    assert.equal(common, lcs(split(before), split(after)), "keeps the longest common subsequence");
  }
});

test("falls back to replacing the changed region when too many edits are needed", () => {
  const before = Array.from({ length: 50 }, (_, index) => `old ${index}`).join("\n");
  const after = Array.from({ length: 50 }, (_, index) => `new ${index}`).join("\n");
  const edits = lineEdits(before, after, { maxEdits: 5 });
  assert.equal(edits.filter((edit) => edit.type === "del").length, 50);
  assert.equal(edits.filter((edit) => edit.type === "add").length, 50);
});
