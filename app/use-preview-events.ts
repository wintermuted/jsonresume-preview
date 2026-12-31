import { useEffect, useState } from "react";
import { liveReload } from "../dev-preview/live-reload.mjs";
import type { PreviewStatus } from "./types.ts";

export interface PreviewEvents {
  status?: PreviewStatus;
  /** False after the stream drops, until it reconnects. */
  connected: boolean;
}

/** Subscribes to the server's status stream, and reloads the page in dev mode. */
export function usePreviewEvents(): PreviewEvents {
  const [status, setStatus] = useState<PreviewStatus>();
  const [connected, setConnected] = useState(true);
  useEffect(() => {
    const events = new EventSource("/__resume-preview/events");
    liveReload(events);
    events.addEventListener("open", () => setConnected(true));
    events.addEventListener("error", () => setConnected(false));
    events.addEventListener("message", (event) => setStatus(JSON.parse(event.data)));
    return () => events.close();
  }, []);
  return { status, connected };
}
