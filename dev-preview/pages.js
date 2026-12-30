// The local home and docs pages: follows the system's color scheme and reloads in dev mode.
import { liveReload } from "/__resume-preview/live-reload.mjs";

const theme = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  document.documentElement.dataset.theme = theme.matches ? "dark" : "default";
}
theme.addEventListener("change", applyTheme);
applyTheme();

liveReload(new EventSource("/__resume-preview/events"));
