import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { flushSync } from "react-dom";
import { liveReload } from "../../dev-preview/live-reload.mjs";
import { DocumentForm, reveal, setSectionCollapsed } from "./DocumentForm.tsx";
import { JsonPane, type JsonView } from "./JsonPane.tsx";
import { prune } from "./model.ts";
import { storedPanes, usePaneLayout } from "./panes.ts";
import { PreviewPane, buildLabels, type PreviewInfo } from "./PreviewPane.tsx";
import { SectionNav } from "./SectionNav.tsx";
import { StoreContext, useStore } from "./shared.tsx";
import { useSignal, type DocId, type EditorStore } from "./store.ts";

const viewStorageKey = "resume-editor-json-view";
const hoverTargets = ".field, .value-row, .item-header, .section-head, .group-label";

function storedView(): JsonView {
  try {
    return localStorage.getItem(viewStorageKey) === "changes" ? "changes" : "full";
  } catch {
    return "full";
  }
}

export function Editor({ store }: { store: EditorStore }) {
  return (
    <StoreContext.Provider value={store}>
      <EditorPage />
    </StoreContext.Provider>
  );
}

function EditorPage() {
  const store = useStore();
  useSignal(store.chrome);
  const form = useRef<HTMLFormElement>(null);
  const bar = useRef<HTMLElement>(null);
  const liveUpdates = useRef<{ retry(): void }>(undefined);
  const [storedPane] = useState(storedPanes);
  const [panes, setPanes] = useState({ json: false, preview: false });
  const [view, setView] = useState(storedView);
  const [build, setBuild] = useState<{
    phase?: string;
    server?: string;
    label: string;
    message: string;
  }>({
    label: "Connecting",
    message: "",
  });
  const [info, setInfo] = useState<PreviewInfo>({ themes: [], theme: undefined, live: false });
  const [infoError, setInfoError] = useState<string>();
  usePaneLayout(panes);

  // The JSON and Preview panes sit side by side only when there's room for both next to the form.
  const roomForBoth = () => matchMedia("(min-width: 90rem)").matches;
  const setJsonOpen = (open: boolean) =>
    setPanes((current) => ({
      json: open,
      preview: open && current.preview && !roomForBoth() ? false : current.preview,
    }));
  const setPreviewOpen = (open: boolean) =>
    setPanes((current) => ({
      preview: open,
      json: open && current.json && !roomForBoth() ? false : current.json,
    }));
  useEffect(() => {
    const query = matchMedia("(min-width: 90rem)");
    const change = () => {
      if (!query.matches)
        setPanes((current) =>
          current.json && current.preview ? { ...current, json: false } : current,
        );
    };
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);

  useEffect(() => {
    const element = bar.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      document.documentElement.style.setProperty(
        "--bar-height",
        `${(entry.target as HTMLElement).offsetHeight}px`,
      );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // A rebuilt form keeps the page where it was, when asked to.
  useLayoutEffect(() => {
    const scroll = store.takeRestoreScroll();
    if (scroll !== undefined) window.scrollTo(0, scroll);
  }, [store, store.generation]);

  const themeChanged = (theme: string | undefined) => {
    if (theme) setInfo((current) => (current.theme === theme ? current : { ...current, theme }));
  };

  const selectTheme = async (theme: string) => {
    try {
      const response = await fetch("/__resume-preview/api/preview/theme", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      themeChanged(body.theme);
      const label = info.themes.find(({ id }) => id === theme)?.label ?? theme;
      store.announce(`Theme changed to ${label}.`);
    } catch (error) {
      store.setStatus(`Could not change the theme: ${(error as Error).message}`, "error");
    }
  };

  const save = () => {
    if (store.saving || !store.dirtyIds().length) return;
    const invalid = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (invalid) {
      reveal(store, invalid);
      invalid.focus();
      store.setStatus("Fix the highlighted field before saving.", "error");
      return;
    }
    store.save(prune);
  };
  const saveFromKeyboard = useEffectEvent(save);

  useEffect(() => {
    const keydown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        saveFromKeyboard();
      }
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (store.dirtyIds().length) event.preventDefault();
    };
    document.addEventListener("keydown", keydown);
    addEventListener("beforeunload", beforeUnload);
    return () => {
      document.removeEventListener("keydown", keydown);
      removeEventListener("beforeunload", beforeUnload);
    };
  }, [store]);

  // Live status: the build badge, changes on disk, the theme, and reloads in dev mode.
  useEffect(() => {
    const events = new EventSource("/__resume-preview/events");
    liveUpdates.current = liveReload(events, {
      canReload: () => !store.saving && !store.dirtyIds().length,
      onBlocked: () =>
        store.setStatus(
          "The editor was updated. Save or discard your changes to load the new version.",
        ),
    });
    events.addEventListener("message", (event) => {
      const state = JSON.parse(event.data);
      const detail: string | undefined = state.failure?.detail;
      setBuild({
        phase: state.phase,
        server: state.phase,
        label: buildLabels[state.phase],
        message: detail ? (detail.match(/Error: (.+)/)?.[1] ?? detail.split("\n")[0]) : "",
      });
      store.syncWithDisk(state.sources);
      themeChanged(state.theme);
    });
    events.addEventListener("error", () =>
      setBuild((current) => ({ ...current, phase: "failed", label: "Disconnected" })),
    );
    return () => events.close();
  }, [store]);

  // Lets a dev-mode reload that waited on unsaved edits go ahead once they're saved or discarded.
  useEffect(() => liveUpdates.current?.retry());

  // Loads the files and preview settings, then restores the panes and the section in the URL.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const loadInfo = async () => {
        try {
          const response = await fetch("/__resume-preview/api/preview");
          const body = await response.json();
          if (!response.ok) throw new Error(body.error);
          setInfo(body);
        } catch (error) {
          setInfoError((error as Error).message);
        }
      };
      await Promise.all([...store.ids.map((id) => store.loadDocument(id)), loadInfo()]);
      flushSync(() => store.rebuild());
      const hashSection = location.hash ? document.getElementById(location.hash.slice(1)) : null;
      const hashed = hashSection ? store.anchors.get(hashSection) : undefined;
      if (hashed && hashSection?.classList.contains("data-section"))
        setSectionCollapsed(store, hashed.key, false);
      if (hashed) store.followAnchor(hashed);
      if (storedPane === "both" && roomForBoth()) setPanes({ json: true, preview: true });
      else if (storedPane === "preview" || storedPane === "both")
        setPanes({ json: false, preview: true });
      else setPanes({ json: storedPane === "open", preview: false });
      const failed = store.ids.filter((id) => store.docs.get(id)?.error);
      store.setStatus(
        failed.length ? `Could not load ${store.fileNames(failed)}.` : "All changes saved.",
        failed.length ? "error" : undefined,
      );
    })();
    // Runs once, after the first render.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changeView = (next: JsonView) => {
    setView(next);
    try {
      localStorage.setItem(viewStorageKey, next);
    } catch {
      // Not persisting the choice is fine.
    }
    store.rescrollFollow();
  };

  const anchorFor = (node: Element | null, selector?: string) => {
    for (
      let step = selector ? (node?.closest(selector) ?? null) : node;
      step && step !== form.current;
      step = step.parentElement
    ) {
      const anchor = store.anchors.get(step);
      if (anchor) return anchor;
    }
    return null;
  };

  const tabKey = (event: KeyboardEvent<HTMLButtonElement>, id: DocId) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const ids = store.ids;
    const index = ids.indexOf(id);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? ids.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : -1) + ids.length) % ids.length;
    store.selectTab(ids[next]);
    document.getElementById(`tab-${ids[next]}`)?.focus();
  };

  const dirty = store.dirtyIds().length > 0;
  const conflicted = store.ids.find((id) => store.docs.get(id)?.conflict);
  const active = store.active;

  return (
    <>
      <header className="editor-bar" ref={bar}>
        <div className="bar-title">
          <h1>Edit resume data</h1>
        </div>
        <div className="wm-tab-bar" role="tablist" aria-label="File">
          {store.ids.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              className={`wm-tab-btn${id === active ? " wm-tab-btn-active" : ""}`}
              data-doc={id}
              aria-controls="editor-panel"
              aria-selected={id === active}
              tabIndex={id === active ? 0 : -1}
              onClick={() => store.selectTab(id)}
              onKeyDown={(event) => tabKey(event, id)}
            >
              {store.files[id]}{" "}
              <span className="tab-dirty" hidden={!store.docs.get(id)?.dirty}>
                Unsaved
              </span>
            </button>
          ))}
        </div>
        <div className="bar-status">
          <p id="save-status" role="status" data-tone={store.status.tone ?? ""}>
            {store.status.message}
          </p>
          <p id="build-line">
            <a id="build-status" className="wm-badge" href="/dashboard" data-phase={build.phase}>
              {build.label}
            </a>{" "}
            <span id="build-message">{build.message}</span>
          </p>
        </div>
        <div className="bar-actions">
          <button
            type="button"
            id="toggle-preview"
            className="wm-btn wm-btn-secondary bar-icon"
            aria-controls="preview-pane"
            aria-pressed={panes.preview}
            aria-label="Preview"
            title="Preview"
            onClick={() => setPreviewOpen(!panes.preview)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </button>
          <button
            type="button"
            id="toggle-changes"
            className="wm-btn wm-btn-secondary bar-icon"
            aria-controls="changes-pane"
            aria-pressed={panes.json}
            aria-label="JSON"
            title="JSON"
            onClick={() => setJsonOpen(!panes.json)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1M16 3h1a2 2 0 0 1 2 2v5a2 2 0 0 0 2 2 2 2 0 0 0-2 2v5a2 2 0 0 1-2 2h-1" />
            </svg>
          </button>
          <span className="bar-divider" aria-hidden="true"></span>
          <button
            type="button"
            id="discard"
            className="wm-btn wm-btn-secondary bar-icon"
            aria-label="Discard changes"
            title="Discard changes"
            disabled={store.saving || !dirty}
            onClick={() => store.discard()}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </button>
          <button
            type="button"
            id="save"
            className="wm-btn wm-btn-primary bar-icon"
            aria-label="Save"
            title="Save (Ctrl+S)"
            aria-keyshortcuts="Control+S"
            disabled={store.saving || !dirty}
            onClick={save}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <path d="M17 21v-8H7v8M7 3v5h8" />
            </svg>
          </button>
        </div>
      </header>

      <div id="conflict" className="conflict" role="alert" hidden={!conflicted}>
        <p id="conflict-message">
          {conflicted &&
            `${store.files[conflicted]} changed on disk after you started editing. ` +
              "Reload it to see the new version and lose your unsaved edits to it, or keep your edits and replace the file when you save."}
        </p>
        <div className="conflict-actions">
          <button
            type="button"
            id="reload-from-disk"
            className="wm-btn wm-btn-secondary"
            onClick={() => conflicted && store.reloadFromDisk(conflicted)}
          >
            Reload from disk
          </button>
          <button
            type="button"
            id="keep-edits"
            className="wm-btn wm-btn-secondary"
            onClick={() => conflicted && store.keepEdits(conflicted)}
          >
            Keep my edits
          </button>
        </div>
      </div>

      <div
        className="editor-layout"
        id="editor-panel"
        role="tabpanel"
        aria-labelledby={`tab-${active}`}
      >
        <nav className="section-nav" aria-label="Sections">
          <SectionNav />
        </nav>
        <form
          id="editor-form"
          noValidate
          ref={form}
          onSubmit={(event) => event.preventDefault()}
          onFocus={(event) => {
            const anchor = anchorFor(event.target);
            if (anchor) store.followAnchor(anchor);
          }}
          onPointerOver={(event) => {
            if (event.pointerType === "mouse" || event.pointerType === "pen")
              store.setHover(anchorFor(event.target as Element, hoverTargets));
          }}
          onPointerLeave={() => store.setHover(null)}
        >
          <DocumentForm
            key={`${active}:${store.generation}`}
            doc={store.activeDoc}
            generation={store.generation}
          />
        </form>
        <Splitter
          id="json-splitter"
          className="json-splitter"
          label="Resize JSON pane"
          controls="changes-pane"
        />
        <JsonPane open={panes.json} view={view} onView={changeView} />
        <Splitter
          id="preview-splitter"
          className="preview-splitter"
          label="Resize Preview pane"
          controls="preview-pane"
        />
        <PreviewPane
          open={panes.preview}
          info={info}
          infoError={infoError}
          phase={build.server}
          onSelectTheme={selectTheme}
        />
      </div>
      <p
        id="announcer"
        className="visually-hidden"
        aria-live="polite"
        ref={(node) => store.setAnnouncer(node)}
      ></p>
    </>
  );
}

function Splitter({
  id,
  className,
  label,
  controls,
}: {
  id: string;
  className: string;
  label: string;
  controls: string;
}) {
  return (
    <div
      id={id}
      className={`pane-splitter ${className}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-controls={controls}
      tabIndex={0}
      title="Drag to resize. Double-click to reset."
    ></div>
  );
}
