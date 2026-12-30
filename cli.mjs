#!/usr/bin/env node
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { startPreview } from "./server.mjs";
import { findThemes, loadTheme, themePackageName } from "./dev-preview/themes.mjs";

const usage = `Usage: jsonresume-preview [--theme <name>] [resume.json]

Options:
  -t, --theme <name>  Theme to start with, such as "even" or "jsonresume-theme-even".
                      Defaults to "pico". Switch themes from the editor's Preview pane.
      --dev           Reload open pages when this tool's editor and dashboard files change.
                      Run under "node --watch" to also restart on server changes.
  -h, --help          Show this help.

Themes are the jsonresume-theme-* packages installed next to your resume or this tool.`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    help: { type: "boolean", short: "h" },
    theme: { type: "string", short: "t" },
    dev: { type: "boolean" },
  },
});
if (values.help) {
  console.log(usage);
} else if (positionals.length > 1) {
  console.error(usage);
  process.exitCode = 1;
} else {
  const file = path.resolve(positionals[0] ?? "resume.json");
  const root = path.dirname(file);
  const filename = path.basename(file);
  try {
    if (!(await stat(file)).isFile()) throw new Error(`${file} is not a file.`);
    const themes = await findThemes([root, path.dirname(fileURLToPath(import.meta.url))]);
    const wanted = themePackageName(values.theme ?? "pico");
    if (!themes.some(({ id }) => id === wanted)) {
      throw new Error(
        `Theme ${wanted} is not installed. Install it next to your resume with "npm install ${wanted}". ` +
          `Installed themes: ${themes.map(({ id }) => id).join(", ") || "none"}.`,
      );
    }
    const renderWith = async (id, resume) =>
      (await loadTheme(themes.find((theme) => theme.id === id)))(resume);
    await startPreview({
      root,
      documents: { resume: filename },
      watchDirectories: ["."],
      standalone: true,
      dev: values.dev,
      themes,
      theme: wanted,
      async renderOutput({ directory, theme }) {
        const resume = JSON.parse(await readFile(file, "utf8"));
        await mkdir(directory, { recursive: true });
        await writeFile(path.join(directory, "resume-long.html"), await renderWith(theme, resume));
      },
      renderPreview: ({ documents, theme }) => renderWith(theme, documents.resume),
    });
  } catch (error) {
    console.error(`JSON Resume Editor: ${error.message}`);
    process.exitCode = 1;
  }
}
