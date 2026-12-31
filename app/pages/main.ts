// Reloads the home and docs pages in dev mode. The pages themselves are static HTML, prerendered by
// prerender.ts.
import { liveReload } from "../../dev-preview/live-reload.mjs";

liveReload(new EventSource("/__resume-preview/events"));
