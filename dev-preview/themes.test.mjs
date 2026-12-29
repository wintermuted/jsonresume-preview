import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { findThemes, loadTheme, themeLabel, themePackageName } from "./themes.mjs";

async function install(modules, name, files) {
  const directory = path.join(modules, name);
  await mkdir(directory, { recursive: true });
  for (const [file, text] of Object.entries(files)) {
    await writeFile(
      path.join(directory, file),
      typeof text === "string" ? text : JSON.stringify(text),
    );
  }
}

test("theme names accept short names and keep full or scoped package names", () => {
  assert.equal(themePackageName("even"), "jsonresume-theme-even");
  assert.equal(themePackageName("jsonresume-theme-even"), "jsonresume-theme-even");
  assert.equal(themePackageName("@me/jsonresume-theme-x"), "@me/jsonresume-theme-x");
  assert.equal(themeLabel("jsonresume-theme-even"), "Even");
  assert.equal(themeLabel("@me/jsonresume-theme-x"), "X (@me)");
});

test("finds installed themes near the resume first and loads their renderers", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "jsonresume-themes-test-"));
  t.after(() => rm(root, { force: true, recursive: true }));
  const project = path.join(root, "project");
  const resumeDirectory = path.join(project, "resume");
  const tool = path.join(root, "tool");
  await mkdir(resumeDirectory, { recursive: true });

  // ESM entry behind a conditional export whose CommonJS build would not load.
  await install(path.join(project, "node_modules"), "jsonresume-theme-near", {
    "package.json": {
      name: "jsonresume-theme-near",
      type: "module",
      exports: { ".": { import: "./esm.js", require: "./broken.cjs" } },
    },
    "esm.js": "export const render = (resume) => `<p>near ${resume.basics.name}</p>`;",
    "broken.cjs": "throw new Error('CommonJS build used');",
  });
  await install(path.join(tool, "node_modules"), "jsonresume-theme-near", {
    "package.json": { name: "jsonresume-theme-near", type: "module", main: "index.js" },
    "index.js": "export const render = () => 'shadowed';",
  });
  await install(path.join(tool, "node_modules"), "@me/jsonresume-theme-scoped", {
    "package.json": { name: "@me/jsonresume-theme-scoped", main: "index.cjs" },
    "index.cjs": "module.exports = { render: async () => 'scoped' };",
  });
  await install(path.join(tool, "node_modules"), "jsonresume-theme-empty", {
    "package.json": { name: "jsonresume-theme-empty", type: "module", main: "index.js" },
    "index.js": "export const name = 'empty';",
  });
  await install(path.join(tool, "node_modules"), "not-a-theme", {
    "package.json": { name: "not-a-theme" },
  });

  const themes = await findThemes([resumeDirectory, tool]);
  assert.deepEqual(
    themes.map(({ id }) => id),
    ["jsonresume-theme-empty", "jsonresume-theme-near", "@me/jsonresume-theme-scoped"],
  );
  const theme = (id) => themes.find((candidate) => candidate.id === id);
  assert.equal(theme("jsonresume-theme-near").from, project, "the resume's copy wins");

  const near = await loadTheme(theme("jsonresume-theme-near"));
  assert.equal(near({ basics: { name: "Alex" } }), "<p>near Alex</p>");
  assert.equal(await (await loadTheme(theme("@me/jsonresume-theme-scoped")))({}), "scoped");
  await assert.rejects(loadTheme(theme("jsonresume-theme-empty")), /does not export a render/);
});
