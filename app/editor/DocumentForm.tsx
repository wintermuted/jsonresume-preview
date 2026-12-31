import { memo, useState } from "react";
import { flushSync } from "react-dom";
import { insertInOrder, resumeSections } from "../../dev-preview/resume-schema.mjs";
import { ArrayEditor, Field, ObjectFields } from "./Fields.tsx";
import {
  expanded,
  humanize,
  isObject,
  sectionIdFor,
  templateObject,
  templated,
  type JsonObject,
  type Key,
} from "./model.ts";
import { SectionIcon, anchorRef, reducedMotion, useStore } from "./shared.tsx";
import { useSignal, type Doc, type EditorStore } from "./store.ts";

/** The form for the active document. It's rebuilt when `generation` changes. */
export const DocumentForm = memo(function DocumentForm({
  doc,
}: {
  doc: Doc | undefined;
  generation: number;
}) {
  const store = useStore();
  if (!doc) return <p className="form-loading">Loading resume data...</p>;
  if (doc.error || !doc.data) {
    const active = store.active;
    return (
      <div className="load-error" role="alert">
        <p>{doc.error}</p>
        <p>Fix the file in your editor; this page reloads it when the file changes.</p>
        <button
          type="button"
          className="wm-btn wm-btn-secondary"
          onClick={() => store.loadDocument(active).then(() => store.rebuild())}
        >
          Try again
        </button>
      </div>
    );
  }
  const data = doc.data;
  return (
    <>
      {store.active === "resume" && <AddSections data={data} />}
      <div className="form-tools">
        <button type="button" className="text-btn" onClick={() => setAllSections(store, true)}>
          Collapse all
        </button>
        <button type="button" className="text-btn" onClick={() => setAllSections(store, false)}>
          Expand all
        </button>
      </div>
      {Object.entries(data).map(([key, value]) => (
        <Section key={key} data={data} name={key} value={value} />
      ))}
    </>
  );
});

function Section({ data, name, value }: { data: JsonObject; name: string; value: unknown }) {
  const store = useStore();
  useSignal(store.sections);
  const [, setCount] = useState(0);
  const sectionId = sectionIdFor(name);
  const nameId = `${sectionId}-name`;
  const bodyId = `${sectionId}-body`;
  const collapsed = store.isCollapsed(name);
  const list = data[name];

  return (
    <section
      ref={anchorRef(store, data, name)}
      className={`data-section${collapsed ? " is-collapsed" : ""}`}
      id={sectionId}
      aria-labelledby={nameId}
    >
      <h2 id={`${sectionId}-heading`} className="section-head">
        <button
          type="button"
          className="section-toggle"
          aria-expanded={!collapsed}
          aria-controls={bodyId}
          onClick={(event) => setSectionCollapsed(store, name, !collapsed, event.currentTarget)}
        >
          <SectionIcon sectionKey={name} resume={store.active === "resume"} />
          <span className="section-name" id={nameId}>
            {humanize(name)}
          </span>
          <span className="section-count">
            {Array.isArray(list) && (
              <>
                {list.length}
                <span className="visually-hidden">{list.length === 1 ? " entry" : " entries"}</span>
              </>
            )}
          </span>
        </button>
      </h2>
      <div className="section-body" id={bodyId} hidden={collapsed}>
        {Array.isArray(value) ? (
          <ArrayEditor parent={data} name={name} onList={() => setCount((count) => count + 1)} />
        ) : isObject(value) ? (
          <ObjectFields object={value} />
        ) : (
          <Field parent={data} name={name} label={humanize(name)} hideLabel />
        )}
      </div>
    </section>
  );
}

function sectionToggle(key: Key) {
  return document.querySelector<HTMLButtonElement>(
    `#${sectionIdFor(key)} > .section-head > .section-toggle`,
  );
}

export function setSectionCollapsed(
  store: EditorStore,
  key: Key,
  collapse: boolean,
  toggle = sectionToggle(key),
) {
  const body = toggle?.closest(".data-section")?.querySelector(":scope > .section-body");
  if (collapse && body?.contains(document.activeElement)) toggle?.focus({ preventScroll: true });
  flushSync(() => store.setCollapsed(key, collapse));
}

function setAllSections(store: EditorStore, collapse: boolean) {
  for (const key of Object.keys(store.activeDoc?.data ?? {}))
    setSectionCollapsed(store, key, collapse);
  store.announce(collapse ? "Collapsed all sections." : "Expanded all sections.");
}

/** Opens whatever hides a control (a collapsed section or entry) so it can be focused. */
export function reveal(store: EditorStore, node: Element) {
  const section = node.closest(".data-section");
  if (section?.classList.contains("is-collapsed")) {
    const anchor = store.anchors.get(section);
    if (anchor) setSectionCollapsed(store, anchor.key, false);
  }
  for (
    let body = node.closest<HTMLElement>(".item-body");
    body;
    body = body.parentElement?.closest<HTMLElement>(".item-body") ?? null
  ) {
    if (body.hidden) {
      const toggle = document.querySelector<HTMLElement>(
        `[aria-controls="${CSS.escape(body.id)}"]`,
      );
      flushSync(() => toggle?.click());
    }
  }
}

/** Opens a section's entry, scrolls to it and focuses it, as when it's picked in the navigation. */
export function openItem(store: EditorStore, key: Key, index: number) {
  setSectionCollapsed(store, key, false);
  const entry = document.querySelector(
    `#${sectionIdFor(key)} > .section-body > .list-editor > .item-list > :nth-child(${index + 1})`,
  );
  if (!entry) return;
  const toggle = entry.querySelector<HTMLElement>(":scope > .item-header > .item-toggle");
  if (toggle?.getAttribute("aria-expanded") === "false") flushSync(() => toggle.click());
  entry.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
  (toggle ?? entry.querySelector<HTMLElement>("input, textarea"))?.focus({ preventScroll: true });
}

// Offers the JSON Resume sections the resume doesn't have yet.
function AddSections({ data }: { data: JsonObject }) {
  const store = useStore();
  const missing = resumeSections.filter(({ key }) => !Object.hasOwn(data, key));
  if (!missing.length) return null;
  const add = (key: string, value: unknown) => {
    const section = Array.isArray(value)
      ? value.map((item) => {
          const entry = isObject(item) ? templateObject([item]) : item;
          if (isObject(entry)) expanded.add(entry);
          return entry;
        })
      : isObject(value)
        ? templateObject([value])
        : value;
    insertInOrder(data, key, section);
    // An added section that's never filled in isn't saved.
    const blanks = templated.get(data) ?? new Set<string>();
    blanks.add(key);
    templated.set(data, blanks);
    store.collapsed[store.active].delete(key);
    flushSync(() => {
      store.markDirty();
      store.rebuild({ keepScroll: true });
    });
    const added = document.getElementById(sectionIdFor(key));
    added?.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
    added
      ?.querySelector<HTMLElement>(".section-body input, .section-body textarea")
      ?.focus({ preventScroll: true });
    store.announce(`Added the ${humanize(key)} section.`);
  };
  return (
    <div className="add-sections" role="group" aria-labelledby="add-section-heading">
      <p className="group-label" id="add-section-heading">
        Add a section
      </p>
      <div className="add-section-list">
        {missing.map(({ key, value }) => (
          <button
            key={key}
            type="button"
            className="wm-btn wm-btn-secondary add-section-btn"
            aria-label={`Add ${humanize(key)} section`}
            onClick={() => add(key, value())}
          >
            <SectionIcon sectionKey={key} resume />
            <span>{humanize(key)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
