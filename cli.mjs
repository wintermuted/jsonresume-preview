#!/usr/bin/env node
import { parseArgs } from "node:util";
import { startPreview } from "./server.mjs";
import { standaloneOptions } from "./dev-preview/standalone.mjs";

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
  try {
    const options = await standaloneOptions(positionals[0] ?? "resume.json", values.theme);
    await startPreview({ ...options, dev: values.dev });
  } catch (error) {
    console.error(`JSON Resume Editor: ${error.message}`);
    process.exitCode = 1;
  }
}
