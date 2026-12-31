import { createContext, useContext } from "react";
import { sectionIcon } from "../../dev-preview/resume-schema.mjs";
import type { Container, Key } from "./model.ts";
import type { EditorStore } from "./store.ts";

export const StoreContext = createContext<EditorStore | null>(null);

export function useStore(): EditorStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error("The editor's components need a StoreContext.");
  return store;
}

/** A ref that records which value a form element stands for, for following it in the JSON pane. */
export function anchorRef(store: EditorStore, parent: Container, key: Key) {
  return (node: Element | null) => {
    if (node) store.anchors.set(node, { parent, key });
  };
}

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function SvgIcon({ paths, className }: { paths: string[]; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

const actionIcons = { up: "M6 15l6-6 6 6", down: "M6 9l6 6 6-6", remove: "M6 6l12 12M18 6L6 18" };
export function ActionIcon({ name }: { name: keyof typeof actionIcons }) {
  return <SvgIcon paths={[actionIcons[name]]} />;
}

// The schema's sections have their own icons, on the resume only.
export function SectionIcon({ sectionKey, resume }: { sectionKey: Key; resume: boolean }) {
  return <SvgIcon paths={sectionIcon(resume ? String(sectionKey) : "")} className="section-icon" />;
}
