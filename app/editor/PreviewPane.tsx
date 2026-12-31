import { useEffect, useRef, useState } from "react";
import { prunedCopy } from "./model.ts";
import { acceptPreviewStorage, withPreviewShim } from "./preview-shim.ts";
import { useStore } from "./shared.tsx";
import { useSignal } from "./store.ts";

export interface PreviewInfo {
  themes: { id: string; label: string }[];
  theme?: string;
  /** Whether the integration can render unsaved edits. */
  live: boolean;
}

export const buildLabels: Record<string, string> = {
  queued: "Queued",
  html: "Rendering HTML",
  downloads: "Generating downloads",
  ready: "Preview up to date",
  failed: "Render failed",
};

interface PreviewPaneProps {
  open: boolean;
  info: PreviewInfo;
  infoError?: string;
  /** The server's build phase; a finished build refreshes the saved-file preview. */
  phase?: string;
  onSelectTheme: (theme: string) => Promise<void>;
}

export function PreviewPane({ open, info, infoError, phase, onSelectTheme }: PreviewPaneProps) {
  const store = useStore();
  const dataVersion = useSignal(store.data);
  const frames = useRef<(HTMLIFrameElement | null)[]>([null, null]);
  // Stable callbacks, so React attaches each frame once and a re-render can't put the visible
  // frame back on standby.
  const [frameRefs] = useState(() =>
    [0, 1].map((index) => (frame: HTMLIFrameElement | null) => {
      if (frame) frame.setAttribute("data-standby", "");
      frames.current[index] = frame;
    }),
  );
  const state = useRef({
    shown: 1,
    pending: undefined as number | undefined,
    load: 0,
    scroll: 0,
    storage: {} as Record<string, string>,
  });
  const [shownMessage, setMessage] = useState<{ hint: string; state: string; tone?: "error" }>();
  const message =
    shownMessage ??
    (infoError
      ? {
          hint: `Could not load the preview settings: ${infoError}`,
          state: "",
          tone: "error" as const,
        }
      : { hint: "Loading preview...", state: "" });
  const [switching, setSwitching] = useState<string>();
  const show = (hint: string, label = "", tone?: "error") =>
    setMessage({ hint, state: label, tone });

  const loaded = (frame: number, load: number) => {
    const current = state.current;
    if (frame !== current.pending || load !== current.load) return;
    current.pending = undefined;
    frames.current[frame]?.removeAttribute("data-standby");
    frames.current[current.shown]?.setAttribute("data-standby", "");
    current.shown = frame;
  };

  // Renders into the hidden frame, and swaps it in once the render has loaded, so updates don't
  // flash. A page whose scripts wait on a slow resource is swapped in anyway after a moment.
  const showPreview = (html: string) => {
    const current = state.current;
    const load = ++current.load;
    const frame = current.shown === 0 ? 1 : 0;
    current.pending = frame;
    const element = frames.current[frame];
    if (element) element.srcdoc = withPreviewShim(html, current.scroll, load, current.storage);
    setTimeout(() => loaded(frame, load), 1500);
  };

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      const current = state.current;
      const from = frames.current.findIndex((frame) => frame?.contentWindow === event.source);
      if (from === -1) return;
      const done = event.data?.resumePreviewLoaded;
      if (typeof done === "number") {
        loaded(from, done);
        return;
      }
      const scroll = event.data?.resumePreviewScroll;
      if (from === current.shown && typeof scroll === "number") current.scroll = scroll;
      const stored = acceptPreviewStorage(event.data?.resumePreviewStorage);
      if (stored) current.storage = stored;
    };
    addEventListener("message", receive);
    return () => removeEventListener("message", receive);
    // `loaded` only reads refs.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live: renders unsaved edits shortly after typing stops, and at once when the pane opens or the
  // theme changes.
  const lastRender = useRef({ open: false, theme: info.theme });
  useEffect(() => {
    const immediate = !lastRender.current.open || lastRender.current.theme !== info.theme;
    lastRender.current = { open, theme: info.theme };
    if (!open || !info.live) return;
    let current = true;
    const timer = setTimeout(
      async () => {
        const loaded = store.ids.filter((id) => store.docs.get(id)?.data);
        if (!loaded.length) {
          show("The resume could not be loaded, so there is nothing to preview.", "", "error");
          return;
        }
        try {
          const response = await fetch("/__resume-preview/api/preview", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              documents: Object.fromEntries(
                loaded.map((id) => [id, prunedCopy(store.docs.get(id)!.data)]),
              ),
            }),
          });
          const body = await response.json();
          if (!response.ok) throw new Error(body.error);
          if (!current) return;
          showPreview(body.html);
          show(
            "Shows your edits as you type, before you save. Links open in a new tab.",
            store.dirtyIds().length ? "Unsaved edits" : "Saved",
          );
        } catch (error) {
          if (current)
            show(
              `Could not render the preview: ${(error as Error).message}`,
              "Out of date",
              "error",
            );
        }
      },
      immediate ? 0 : 300,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [open, info.live, info.theme, dataVersion]);

  // Used when the integration can't render unsaved edits: shows the last build of the saved files,
  // when the pane opens and after each build.
  const htmlReady = phase === "downloads" || phase === "ready";
  const [lastPhase, setLastPhase] = useState(phase);
  const [builds, setBuilds] = useState(0);
  if (phase !== lastPhase) {
    setLastPhase(phase);
    if (htmlReady && lastPhase !== "downloads") setBuilds(builds + 1);
  }
  useEffect(() => {
    if (!open || info.live) return;
    const load = state.current.load;
    (async () => {
      try {
        const response = await fetch("/resume-long.html", { cache: "no-store" });
        if (!response.ok) throw new Error("No build is available yet.");
        const html = (await response.text()).replace(
          /<script\b[^>]*\bsrc="\/@vite\/client"[^>]*>\s*<\/script>/g,
          "",
        );
        if (load !== state.current.load) return;
        showPreview(html);
        show("Shows the last build of the saved files. Save to update it.", "Saved version");
      } catch (error) {
        show((error as Error).message, "", "error");
      }
    })();
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [open, info.live, builds]);

  const stateLabel = !info.live && open && phase && !htmlReady ? buildLabels[phase] : message.state;

  return (
    <aside
      id="preview-pane"
      className="changes-pane preview-pane"
      aria-labelledby="preview-heading"
      hidden={!open}
    >
      <div className="changes-head">
        <h2 id="preview-heading">Preview</h2>
        <label className="theme-picker" id="theme-picker" hidden={info.themes.length < 2}>
          Theme
          <select
            id="theme-select"
            value={switching ?? info.theme ?? ""}
            disabled={switching !== undefined}
            onChange={(event) => {
              const theme = event.currentTarget.value;
              setSwitching(theme);
              onSelectTheme(theme).finally(() => setSwitching(undefined));
            }}
          >
            {info.themes.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <p id="preview-state" className="changes-stat">
          {stateLabel}
        </p>
      </div>
      <p id="preview-hint" className="changes-hint" data-tone={message.tone ?? ""}>
        {message.hint}
      </p>
      <div className="preview-frames" id="preview-frames">
        {[0, 1].map((index) => (
          <iframe
            key={index}
            title="Resume preview"
            // Scripts run in an opaque origin, so theme code can't call the editor's documents API
            // (ADR 0002). Never add allow-same-origin.
            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
            ref={frameRefs[index]}
          />
        ))}
      </div>
    </aside>
  );
}
