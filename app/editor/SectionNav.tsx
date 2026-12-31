import { useLayoutEffect, useRef, type MouseEvent } from "react";
import { openItem, setSectionCollapsed } from "./DocumentForm.tsx";
import { humanize, isObject, navEntries, sectionIdFor } from "./model.ts";
import { SectionIcon, useStore } from "./shared.tsx";
import { useSignal } from "./store.ts";

// Keeps a link inside the scrolling navigation without moving the page.
function keepInView(container: Element, node: Element) {
  const box = container.getBoundingClientRect();
  const rect = node.getBoundingClientRect();
  if (rect.top < box.top) container.scrollTop -= box.top - rect.top + 8;
  else if (rect.bottom > box.bottom) container.scrollTop += rect.bottom - box.bottom + 8;
}

// The side navigation lists each section and, for lists of entries, the entries themselves.
export function SectionNav() {
  const store = useStore();
  useSignal(store.data);
  useSignal(store.marks);
  const list = useRef<HTMLUListElement>(null);
  const doc = store.activeDoc;
  const resume = store.active === "resume";

  const [section, index] = store.follow?.path ?? [];
  const entries =
    !doc?.data || doc.error
      ? []
      : Object.entries(doc.data).map(([key, value]) => ({
          key,
          items: Array.isArray(value) && value.some(isObject) ? navEntries(key, value) : [],
        }));
  const current =
    section === undefined
      ? undefined
      : typeof index === "number" &&
          entries.some(
            ({ key, items }) => key === section && items.some((item) => item.index === index),
          )
        ? `${section}:${index}`
        : entries.some(({ key }) => key === section)
          ? String(section)
          : undefined;

  useLayoutEffect(() => {
    const link = list.current?.querySelector('a[aria-current="location"]');
    const container = list.current?.closest(".section-nav");
    if (link && container) keepInView(container, link);
  }, [current]);

  const click = (event: MouseEvent<HTMLUListElement>) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>("a[data-section]");
    const key = link?.dataset.section;
    if (!link || key === undefined || !document.getElementById(sectionIdFor(key))) return;
    if (link.dataset.item !== undefined) {
      event.preventDefault();
      openItem(store, key, Number(link.dataset.item));
      return;
    }
    if (store.isCollapsed(key)) setSectionCollapsed(store, key, false);
    store.followAnchor({ parent: doc!.data!, key });
  };

  return (
    // The links handle their own clicks; the list only delegates them.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <ul className="wm-side-nav" id="section-nav" ref={list} onClick={click}>
      {entries.map(({ key, items }) => (
        <li key={key}>
          <a
            href={`#${sectionIdFor(key)}`}
            data-section={key}
            aria-current={current === key ? "location" : undefined}
          >
            <SectionIcon sectionKey={key} resume={resume} />
            <span>{humanize(key)}</span>
          </a>
          {items.length > 0 && (
            <ol className="nav-items">
              {items.map((item) => (
                <li key={item.index}>
                  <a
                    href={`#${sectionIdFor(key)}`}
                    data-section={key}
                    data-item={item.index}
                    title={item.tooltip}
                    aria-current={current === `${key}:${item.index}` ? "location" : undefined}
                  >
                    {item.text}
                  </a>
                </li>
              ))}
            </ol>
          )}
        </li>
      ))}
    </ul>
  );
}
