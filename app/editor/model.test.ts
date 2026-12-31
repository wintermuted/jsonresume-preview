import assert from "node:assert/strict";
import test from "node:test";
import { newItem, prune, prunedCopy } from "./model.ts";
import { acceptPreviewStorage, deferRemoteStyles, withPreviewShim } from "./preview-shim.ts";

test("a save prunes the same untouched template blanks the panes leave out", () => {
  const entry = newItem([{ name: "Studio", years: 2, current: true, highlights: ["Shipped"] }]);
  assert.deepEqual(entry, { name: "", years: 2, current: false, highlights: [] });
  const filled = newItem([{ name: "Studio" }]) as { name: string };
  filled.name = "Second Co";
  const data = { work: [entry, filled], skills: [""], basics: { label: "" } };

  const shown = prunedCopy(data);
  const stats = { removed: 0 };
  prune(data, stats);
  assert.deepEqual(data, shown);
  // A file's own empty values stay; only blanks the editor added are dropped.
  assert.deepEqual(data, {
    work: [{ years: 2, current: false }, { name: "Second Co" }],
    skills: [],
    basics: { label: "" },
  });
  assert.equal(stats.removed, 3);
});

test("withPreviewShim injects the shim after <head> and escapes stored strings", () => {
  const html = withPreviewShim(
    "<html><head><title>R</title></head><body>Hi</body></html>",
    120,
    7,
    { note: "</script><script>alert(1)</script>" },
  );
  assert.match(html, /^<html><head><base target="_blank"><script>/);
  assert.match(html, /resumePreviewLoaded: 7/);
  assert.doesNotMatch(html, /<\/script><script>alert/);
  assert.equal(withPreviewShim("<p>Bare</p>", 0, 1, {}).endsWith("<p>Bare</p>"), true);
});

test("deferRemoteStyles defers only remote stylesheets without their own loading", () => {
  const remote = '<link rel="stylesheet" href="https://fonts.example/css">';
  const local = '<link rel="stylesheet" href="/theme.css">';
  const handled = '<link rel="stylesheet" href="//cdn.example/a.css" media="screen">';
  assert.equal(
    deferRemoteStyles(remote + local + handled),
    `<link rel="stylesheet" href="https://fonts.example/css" media="print" onload="this.media='all'">` +
      local +
      handled,
  );
});

test("acceptPreviewStorage keeps string entries up to 64 KB", () => {
  assert.deepEqual(acceptPreviewStorage({ a: "1", b: 2 }), { a: "1" });
  assert.equal(acceptPreviewStorage("a"), undefined);
  assert.equal(acceptPreviewStorage({ big: "x".repeat(64 * 1024) }), undefined);
});
