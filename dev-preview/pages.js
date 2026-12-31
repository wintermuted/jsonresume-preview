// Reload the local home and docs pages in dev mode.
import { liveReload } from "/__resume-preview/live-reload.mjs";

liveReload(new EventSource("/__resume-preview/events"));
