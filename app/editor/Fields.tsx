import { useId, useLayoutEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { resumeItems } from "../../dev-preview/resume-schema.mjs";
import {
  capitalize,
  collectSamples,
  expanded,
  fieldProblems,
  humanize,
  isLong,
  isObject,
  itemTitle,
  longListKeys,
  newItem,
  singular,
  type Container,
  type JsonObject,
  type Key,
} from "./model.ts";
import { ActionIcon, anchorRef, useStore } from "./shared.tsx";

interface FieldProps {
  parent: Container;
  name: Key;
  label?: string;
  hideLabel?: boolean;
  long?: boolean;
  onChange?: () => void;
}

const read = (parent: Container, key: Key) => (parent as Record<Key, unknown>)[key];
const write = (parent: Container, key: Key, value: unknown) => {
  (parent as Record<Key, unknown>)[key] = value;
};

// Controls are uncontrolled: they write into the data as you type, and the form is rebuilt from
// the data when it changes from outside, such as after a reload.
export function Field({ parent, name, label, hideLabel, long: override, onChange }: FieldProps) {
  const store = useStore();
  const id = useId();
  const messageId = `${id}-message`;
  const [initial] = useState(() => read(parent, name));
  const [problems, setProblems] = useState(() => fieldProblems(name, initial));
  const [blocking, setBlocking] = useState(false);
  const long =
    typeof initial === "string" || initial === null ? isLong(name, initial ?? "", override) : false;
  const keyName = String(name);

  const change = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const control = event.currentTarget;
    if (typeof initial === "boolean") write(parent, name, (control as HTMLInputElement).checked);
    else if (typeof initial === "number") {
      const number = (control as HTMLInputElement).valueAsNumber;
      if (control.value.trim() === "" || !Number.isFinite(number)) {
        setProblems(["Enter a number."]);
        setBlocking(true);
        return;
      }
      write(parent, name, number);
    } else write(parent, name, control.value);
    setProblems(fieldProblems(name, read(parent, name)));
    setBlocking(false);
    store.markDirty();
    onChange?.();
  };

  const common = {
    id,
    onChange: change,
    "aria-invalid": blocking ? ("true" as const) : undefined,
    "aria-describedby": problems.length ? messageId : undefined,
    spellCheck: /^(url|website|src|\$schema|id|email)$/.test(keyName) ? false : undefined,
    placeholder: keyName.endsWith("Date") ? "YYYY-MM-DD" : undefined,
    className: keyName === "definition" ? "code" : undefined,
  };
  let control;
  if (typeof initial === "boolean")
    control = <input type="checkbox" {...common} defaultChecked={initial} />;
  else if (typeof initial === "number")
    control = <input type="number" step="any" {...common} defaultValue={String(initial)} />;
  else if (long)
    control = <textarea rows={2} {...common} defaultValue={(initial as string | null) ?? ""} />;
  else control = <input type="text" {...common} defaultValue={String(initial ?? "")} />;

  return (
    <div
      ref={anchorRef(store, parent, name)}
      className={`field${long ? " field-wide" : ""}${typeof initial === "boolean" ? " field-check" : ""}`}
    >
      <label htmlFor={id} className={hideLabel ? "visually-hidden" : undefined}>
        {label ?? humanize(name)}
      </label>
      {control}
      <p
        className={`field-message${blocking ? " is-error" : ""}`}
        id={messageId}
        hidden={!problems.length}
      >
        {problems.join(" ")}
      </p>
    </div>
  );
}

export function ObjectFields({ object, onChange }: { object: JsonObject; onChange?: () => void }) {
  const store = useStore();
  return (
    <div className="fields">
      {Object.entries(object).map(([key, value]) => {
        if (Array.isArray(value))
          return <ListGroup key={key} parent={object} name={key} onChange={onChange} />;
        if (isObject(value))
          return (
            <fieldset key={key} ref={anchorRef(store, object, key)} className="group field-wide">
              <legend className="group-label">{humanize(key)}</legend>
              <ObjectFields object={value} onChange={onChange} />
            </fieldset>
          );
        return <Field key={key} parent={object} name={key} onChange={onChange} />;
      })}
    </div>
  );
}

function ListGroup({
  parent,
  name,
  onChange,
}: {
  parent: JsonObject;
  name: string;
  onChange?: () => void;
}) {
  const store = useStore();
  const labelId = useId();
  return (
    <div
      ref={anchorRef(store, parent, name)}
      className="group field-wide"
      role="group"
      aria-labelledby={labelId}
    >
      <p className="group-label" id={labelId}>
        {humanize(name)}
      </p>
      <ArrayEditor parent={parent} name={name} onChange={onChange} />
    </div>
  );
}

type FocusTarget =
  | { index: number; action: "up" | "down" | "primary" }
  | { index: number; field: true }
  | { add: true };

interface ArrayEditorProps {
  parent: Container;
  name: Key;
  onChange?: () => void;
  /** Called after the list gains, loses or reorders entries. */
  onList?: () => void;
}

export function ArrayEditor({ parent, name, onChange, onList }: ArrayEditorProps) {
  const store = useStore();
  const container = useRef<HTMLDivElement>(null);
  // Each change to the list's entries redraws it, as entries move between positions.
  const [draw, setDraw] = useState(0);
  const focus = useRef<FocusTarget | undefined>(undefined);
  const list = read(parent, name) as unknown[];
  const label = capitalize(singular(name));

  const redraw = (target: FocusTarget) => {
    focus.current = target;
    setDraw((count) => count + 1);
  };

  useLayoutEffect(() => {
    const target = focus.current;
    if (!target) return;
    focus.current = undefined;
    onList?.();
    const node = container.current;
    if (!node) return;
    if ("add" in target) {
      node.querySelector<HTMLElement>(":scope > .add-btn")?.focus();
      return;
    }
    const row = node.querySelector(":scope > ol")?.children[target.index];
    const element =
      "field" in target
        ? row?.querySelector<HTMLElement>("input, textarea")
        : (row?.querySelector<HTMLElement>(
            `.item-header [data-action="${target.action}"], :scope > .row-actions [data-action="${target.action}"]`,
          ) ?? row?.querySelector<HTMLElement>("input, textarea"));
    element?.focus();
    // `onList` comes from the parent's render; only a redraw should run this.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [draw]);

  const add = () => {
    const doc = store.activeDoc!;
    let samples = list.length ? list : collectSamples(doc.data, name);
    if (!samples.length) samples = doc.shapes.get(String(name)) ?? [];
    if (!samples.length && store.active === "resume" && Object.hasOwn(resumeItems, name))
      samples = [resumeItems[name as string]];
    const item = newItem(samples);
    list.push(item);
    if (isObject(item)) expanded.add(item);
    store.markDirty();
    redraw({ index: list.length - 1, field: true });
    store.announce(`Added ${singular(name)} ${list.length}.`);
  };

  const long =
    longListKeys.has(String(name)) ||
    list.some((value) => typeof value === "string" && value.length > 80);
  return (
    <div
      className="list-editor"
      ref={(node) => {
        container.current = node;
        if (node) store.anchors.set(node, { parent, key: name });
      }}
    >
      {list.length ? (
        <ol key={draw} className={list.some(isObject) ? "item-list" : "value-list"}>
          {list.map((item, index) => {
            const itemName = `${label} ${index + 1}`;
            const actions = (
              <ItemActions list={list} index={index} name={itemName} redraw={redraw} />
            );
            return isObject(item) ? (
              <ListItem
                key={index}
                list={list}
                index={index}
                item={item}
                name={itemName}
                actions={actions}
              />
            ) : (
              <li key={index} ref={anchorRef(store, list, index)} className="value-row">
                <span className="value-index" aria-hidden="true">
                  {index + 1}
                </span>
                <Field
                  parent={list}
                  name={index}
                  label={itemName}
                  hideLabel
                  long={long}
                  onChange={onChange}
                />
                {actions}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="empty-list">No {singular(name)} entries yet.</p>
      )}
      <button type="button" className="wm-btn wm-btn-secondary add-btn" onClick={add}>
        Add {singular(name)}
      </button>
    </div>
  );
}

function ListItem(props: {
  list: unknown[];
  index: number;
  item: JsonObject;
  name: string;
  actions: ReactNode;
}) {
  const { list, index, item, name, actions } = props;
  const store = useStore();
  const bodyId = useId();
  const [open, setOpen] = useState(() => expanded.has(item));
  // A body stays rendered once opened, so its fields keep their state while it's collapsed.
  const [filled, setFilled] = useState(open);
  const [, setTitles] = useState(0);
  const summary = itemTitle(item);

  const toggle = () => {
    const next = !open;
    if (next) {
      expanded.add(item);
      setFilled(true);
    } else expanded.delete(item);
    setOpen(next);
  };

  return (
    <li ref={anchorRef(store, list, index)} className="item">
      <div className="item-header">
        <button
          type="button"
          className="item-toggle"
          data-action="primary"
          aria-controls={bodyId}
          aria-expanded={open}
          onClick={toggle}
        >
          <span className="item-title">{summary.title ?? name}</span>
          <span className="item-meta">{summary.meta}</span>
        </button>
        {actions}
      </div>
      <div className="item-body" id={bodyId} hidden={!open}>
        {filled && <ObjectFields object={item} onChange={() => setTitles((count) => count + 1)} />}
      </div>
    </li>
  );
}

function ItemActions(props: {
  list: unknown[];
  index: number;
  name: string;
  redraw: (target: FocusTarget) => void;
}) {
  const { list, index, name, redraw } = props;
  const store = useStore();
  const move = (offset: number) => () => {
    const target = index + offset;
    [list[index], list[target]] = [list[target], list[index]];
    store.markDirty();
    const action =
      target === 0 ? "down" : target === list.length - 1 ? "up" : offset < 0 ? "up" : "down";
    redraw({ index: target, action });
    store.announce(`Moved ${name} to position ${target + 1} of ${list.length}.`);
  };
  const remove = () => {
    list.splice(index, 1);
    store.markDirty();
    redraw(
      list.length ? { index: Math.min(index, list.length - 1), action: "primary" } : { add: true },
    );
    store.announce(`Removed ${name}. Save to apply, or discard changes to restore it.`);
  };
  const button = (
    action: "up" | "down" | "remove",
    label: string,
    disabled: boolean,
    onClick: () => void,
  ) => (
    <button
      type="button"
      className="icon-btn"
      data-action={action}
      disabled={disabled}
      title={label}
      aria-label={`${label}: ${name}`}
      onClick={onClick}
    >
      <ActionIcon name={action} />
    </button>
  );
  return (
    <div className="row-actions">
      {button("up", "Move up", index === 0, move(-1))}
      {button("down", "Move down", index === list.length - 1, move(1))}
      {button("remove", "Remove", false, remove)}
    </div>
  );
}
