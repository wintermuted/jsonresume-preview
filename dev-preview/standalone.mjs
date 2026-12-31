import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findThemes, loadTheme, themePackageName } from "./themes.mjs";

/**
 * Returns the preview server options for one resume file.
 * @throws {Error} If the file is missing or the theme is not installed.
 */
export async function standaloneOptions(resumeFile, themeName = "pico") {
  const file = path.resolve(resumeFile);
  const root = path.dirname(file);
  const filename = path.basename(file);
  if (!(await stat(file)).isFile()) throw new Error(`${file} is not a file.`);
  const themes = await findThemes([root, fileURLToPath(new URL("..", import.meta.url))]);
  const wanted = themePackageName(themeName);
  if (!themes.some(({ id }) => id === wanted)) {
    throw new Error(
      `Theme ${wanted} is not installed. Install it next to your resume with "npm install ${wanted}". ` +
        `Installed themes: ${themes.map(({ id }) => id).join(", ") || "none"}.`,
    );
  }
  const renderWith = async (id, resume) =>
    (await loadTheme(themes.find((theme) => theme.id === id)))(resume);
  return {
    root,
    documents: { resume: filename },
    watchDirectories: ["."],
    standalone: true,
    themes,
    theme: wanted,
    async renderOutput({ directory, theme }) {
      const resume = JSON.parse(await readFile(file, "utf8"));
      await mkdir(directory, { recursive: true });
      await writeFile(path.join(directory, "resume-long.html"), await renderWith(theme, resume));
    },
    renderPreview: ({ documents, theme }) => renderWith(theme, documents.resume),
  };
}
