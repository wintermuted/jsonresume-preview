import assert from "node:assert/strict";
import test from "node:test";
import { outputStatus, sectionContents, stageStatus } from "./model.ts";

test("stageStatus reports downloads waiting on a failed HTML render", () => {
  const failure = { stage: "html" as const, detail: "Bad JSON" };
  assert.equal(
    stageStatus("previous", "html", "failed", failure),
    "Failed · Last successful output available",
  );
  assert.equal(
    stageStatus("unavailable", "downloads", "failed", failure),
    "Waiting for valid HTML",
  );
  assert.equal(stageStatus("current", "html", "queued", undefined), "Up to date");
});

test("outputStatus explains missing downloads only outside standalone mode", () => {
  assert.equal(
    outputStatus("unavailable", "unavailable", true),
    "Links appear after the first successful render.",
  );
  assert.equal(outputStatus("current", "unavailable", true), "");
  assert.match(outputStatus("current", "unavailable", false), /Downloads appear after/);
  assert.match(outputStatus("current", "previous", false), /last successful export/);
});

test("sectionContents counts list entries and folder files", () => {
  assert.equal(sectionContents({ name: "work", type: "list", count: 1, fields: [] }), "1 entry");
  assert.equal(sectionContents({ name: "img", type: "folder", count: 2, fields: [] }), "2 files");
});
