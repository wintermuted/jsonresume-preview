#!/usr/bin/env node
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { render } from "jsonresume-theme-pico";
import { startPreview } from "./server.mjs";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { help: { type: "boolean", short: "h" } },
});
if (values.help) {
  console.log("Usage: jsonresume-preview [resume.json]");
} else if (positionals.length > 1) {
  console.error("Usage: jsonresume-preview [resume.json]");
  process.exitCode = 1;
} else {
  const file = path.resolve(positionals[0] ?? "resume.json");
  const root = path.dirname(file);
  const filename = path.basename(file);
  try {
    if (!(await stat(file)).isFile()) throw new Error(`${file} is not a file.`);
    await startPreview({
      root,
      documents: { resume: filename },
      watchDirectories: ["."],
      standalone: true,
      async renderOutput({ directory }) {
        const resume = JSON.parse(await readFile(file, "utf8"));
        await mkdir(directory, { recursive: true });
        await writeFile(path.join(directory, "long-form.html"), await render(resume));
      },
    });
  } catch (error) {
    console.error(`Resume preview: ${error.message}`);
    process.exitCode = 1;
  }
}
