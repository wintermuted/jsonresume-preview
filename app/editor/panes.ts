import { useEffect, useRef } from "react";

// The JSON and Preview panes can be resized with their splitters, by pointer or keyboard. Widths
// are stored per pane; 0 means the default split.
const minPaneWidth = 320;
const minFormWidth = 320;

interface Pane {
  id: "json" | "preview";
  element: HTMLElement;
  splitter: HTMLElement;
  key: string;
  open: () => boolean;
  width: number;
}

function readStored(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function usePaneLayout(open: { json: boolean; preview: boolean }) {
  const current = useRef(open);
  const api = useRef<{ applyOpen(): void } | undefined>(undefined);

  useEffect(() => {
    const layout = document.getElementById("editor-panel");
    const find = (id: string) => document.getElementById(id);
    if (!layout) return;
    const panes: Pane[] = [
      {
        id: "json",
        element: find("changes-pane")!,
        splitter: find("json-splitter")!,
        key: "resume-editor-json-width",
        open: () => current.current.json,
        width: 0,
      },
      {
        id: "preview",
        element: find("preview-pane")!,
        splitter: find("preview-splitter")!,
        key: "resume-editor-preview-width",
        open: () => current.current.preview,
        width: 0,
      },
    ];
    for (const pane of panes) pane.width = Number(readStored(pane.key)) || 0;

    const columnGap = () => parseFloat(getComputedStyle(layout).columnGap) || 0;
    const maxPaneWidth = (pane: Pane) => {
      const box = layout.getBoundingClientRect();
      const nav = layout.querySelector(".section-nav")?.getBoundingClientRect().width ?? 0;
      const others = panes
        .filter((other) => other !== pane && other.open())
        .reduce((sum, other) => sum + other.element.getBoundingClientRect().width + columnGap(), 0);
      return Math.max(minPaneWidth, box.width - nav - columnGap() * 2 - minFormWidth - others);
    };
    const applyPaneWidth = (pane: Pane, width: number, { store = false } = {}) => {
      pane.width = width
        ? Math.round(Math.min(Math.max(width, minPaneWidth), maxPaneWidth(pane)))
        : 0;
      const property = `--${pane.id}-width`;
      if (pane.width) layout.style.setProperty(property, `${pane.width}px`);
      else layout.style.removeProperty(property);
      pane.splitter.setAttribute(
        "aria-valuenow",
        String(Math.round(pane.element.getBoundingClientRect().width || pane.width)),
      );
      pane.splitter.setAttribute("aria-valuemin", String(minPaneWidth));
      pane.splitter.setAttribute("aria-valuemax", String(Math.round(maxPaneWidth(pane))));
      if (!store) return;
      try {
        if (pane.width) localStorage.setItem(pane.key, String(pane.width));
        else localStorage.removeItem(pane.key);
      } catch {
        // Not persisting the width is fine.
      }
    };
    // Fixes the other open panes at their current size, so only the form gives up or takes space.
    const pinOtherPanes = (pane: Pane) => {
      for (const other of panes) {
        if (other !== pane && other.open() && !other.width)
          applyPaneWidth(other, other.element.getBoundingClientRect().width);
      }
    };

    const cleanups: (() => void)[] = [];
    const listen = <K extends keyof HTMLElementEventMap>(
      target: HTMLElement,
      type: K,
      handler: (event: HTMLElementEventMap[K]) => void,
    ) => {
      target.addEventListener(type, handler);
      cleanups.push(() => target.removeEventListener(type, handler));
    };
    for (const pane of panes) {
      const { splitter } = pane;
      const currentWidth = () => pane.width || pane.element.getBoundingClientRect().width;
      listen(splitter, "pointerdown", (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        splitter.setPointerCapture(event.pointerId);
        splitter.focus();
        pinOtherPanes(pane);
        document.documentElement.toggleAttribute("data-resizing", true);
        splitter.toggleAttribute("data-active", true);
        const right = pane.element.getBoundingClientRect().right;
        const move = (moveEvent: PointerEvent) =>
          applyPaneWidth(pane, right - moveEvent.clientX - columnGap() / 2);
        const end = () => {
          document.documentElement.toggleAttribute("data-resizing", false);
          splitter.toggleAttribute("data-active", false);
          splitter.removeEventListener("pointermove", move);
          splitter.removeEventListener("pointerup", end);
          splitter.removeEventListener("pointercancel", end);
          for (const each of panes)
            if (each.open()) applyPaneWidth(each, each.width, { store: true });
        };
        splitter.addEventListener("pointermove", move);
        splitter.addEventListener("pointerup", end);
        splitter.addEventListener("pointercancel", end);
      });
      listen(splitter, "dblclick", () => applyPaneWidth(pane, 0, { store: true }));
      listen(splitter, "keydown", (event) => {
        const step = event.shiftKey ? 64 : 16;
        const keys: Record<string, () => number> = {
          ArrowLeft: () => currentWidth() + step,
          ArrowRight: () => currentWidth() - step,
          Home: () => maxPaneWidth(pane),
          End: () => minPaneWidth,
        };
        if (!keys[event.key]) return;
        event.preventDefault();
        pinOtherPanes(pane);
        applyPaneWidth(pane, keys[event.key](), { store: true });
      });
    }
    const resize = () => {
      for (const pane of panes) if (pane.open() && pane.width) applyPaneWidth(pane, pane.width);
    };
    addEventListener("resize", resize);
    cleanups.push(() => removeEventListener("resize", resize));
    api.current = {
      applyOpen() {
        for (const pane of panes) if (pane.open()) applyPaneWidth(pane, pane.width);
      },
    };
    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }, []);

  // Records which panes are open, and lays them out.
  useEffect(() => {
    current.current = { json: open.json, preview: open.preview };
    try {
      localStorage.setItem(
        "resume-editor-changes",
        open.json && open.preview
          ? "both"
          : open.json
            ? "open"
            : open.preview
              ? "preview"
              : "closed",
      );
    } catch {
      // Not persisting the choice is fine.
    }
    const root = document.documentElement;
    root.toggleAttribute("data-changes", open.json || open.preview);
    root.toggleAttribute("data-json-open", open.json);
    root.toggleAttribute("data-preview-open", open.preview);
    api.current?.applyOpen();
  }, [open.json, open.preview]);
}

/** Which panes were open last time: the JSON pane's "open" predates the Preview pane. */
export function storedPanes(): string {
  return readStored("resume-editor-changes") ?? "closed";
}
