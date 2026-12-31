// The editor's state. Documents are edited in place, as the forms are bound to the objects in them,
// so components subscribe to signals rather than to immutable snapshots.
import { useSyncExternalStore } from "react";
import {
  pathOf,
  rememberShapes,
  type Container,
  type JsonObject,
  type Key,
  type Path,
} from "./model.ts";

export class Signal {
  version = 0;
  #listeners = new Set<() => void>();
  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  notify() {
    this.version++;
    for (const listener of this.#listeners) listener();
  }
}

/** Re-renders the component whenever the signal fires. */
export function useSignal(signal: Signal): number {
  return useSyncExternalStore(signal.subscribe, () => signal.version);
}

export type DocId = "resume" | "profile";
export type Tone = "error" | "success" | undefined;

export interface Doc {
  data?: JsonObject;
  hash?: string;
  error?: string;
  dirty: boolean;
  conflict: boolean;
  revision: number;
  shapes: Map<string, unknown[]>;
  /** Hashes of versions this editor has already seen, so their change events are ignored. */
  stale: Set<string>;
}

/** A form element's place in the data: the object or list that holds it, and its key there. */
export interface Anchor {
  parent: Container;
  key: Key;
}

export interface Follow {
  path: Path;
  scroll: boolean;
  settleUntil?: number;
}

export interface SourceStatus {
  id: string;
  hash?: string;
}

const api = (id: DocId) => `/__resume-preview/api/documents/${id}`;
const collapsedStorageKey = "resume-editor-collapsed";

async function json<T>(response: Response): Promise<T> {
  const body = await response.json();
  if (!response.ok) throw Object.assign(new Error(body.error), { status: response.status });
  return body;
}

export class EditorStore {
  readonly standalone: boolean;
  readonly files: Partial<Record<DocId, string>>;
  readonly docs = new Map<DocId, Doc>();
  active: DocId;
  saving = false;
  status: { message: string; tone: Tone } = { message: "Loading...", tone: undefined };
  /** Bumped to rebuild the form from the data, as after a reload or a tab switch. */
  generation = 0;
  /** The window scroll to restore after the next rebuild. */
  restoreScroll?: number;
  collapsed: Record<string, Set<string>>;
  follow: Follow | null = null;
  hover: { path: Path } | null = null;
  readonly anchors = new WeakMap<Element, Anchor>();
  announcer: HTMLElement | null = null;

  /** Saving, dirty state, conflicts and the status line. */
  readonly chrome = new Signal();
  /** Any change to the documents' data. */
  readonly data = new Signal();
  /** Collapsed sections. */
  readonly sections = new Signal();
  /** What the form has in focus or under the pointer, followed in the JSON pane. */
  readonly marks = new Signal();

  #syncing = new Set<string>();

  constructor({ standalone, search }: { standalone: boolean; search: string }) {
    this.standalone = standalone;
    this.files = standalone
      ? { resume: "resume.json" }
      : { resume: "resume.json", profile: "general.json" };
    this.active =
      !standalone && new URLSearchParams(search).get("file") === "profile" ? "profile" : "resume";
    this.collapsed = Object.fromEntries(this.ids.map((id) => [id, new Set<string>()]));
    try {
      const saved = JSON.parse(localStorage.getItem(collapsedStorageKey) ?? "null");
      for (const id of this.ids) {
        if (Array.isArray(saved?.[id])) this.collapsed[id] = new Set(saved[id].map(String));
      }
    } catch {
      // Sections then simply start expanded.
    }
  }

  get ids(): DocId[] {
    return Object.keys(this.files) as DocId[];
  }

  get activeDoc(): Doc | undefined {
    return this.docs.get(this.active);
  }

  dirtyIds(): DocId[] {
    return this.ids.filter((id) => this.docs.get(id)?.dirty);
  }

  fileNames(ids: DocId[]): string {
    return ids.map((id) => this.files[id]).join(" and ");
  }

  setStatus(message: string, tone?: Tone) {
    this.status = { message, tone };
    this.chrome.notify();
  }

  announce(message: string) {
    const announcer = this.announcer;
    if (!announcer) return;
    announcer.textContent = "";
    requestAnimationFrame(() => {
      announcer.textContent = message;
    });
  }

  rebuild({ keepScroll = false } = {}) {
    this.generation++;
    this.restoreScroll = keepScroll ? window.scrollY : undefined;
    this.hover = null;
    this.#hoverAnchor = null;
    this.chrome.notify();
    this.data.notify();
  }

  async loadDocument(id: DocId) {
    const previous = this.docs.get(id);
    const shapes = previous?.shapes ?? new Map<string, unknown[]>();
    try {
      const body = await json<{ data: JsonObject; hash: string; path: string }>(
        await fetch(api(id)),
      );
      if (this.standalone) this.files[id] = body.path;
      for (const [name, samples] of rememberShapes(body.data)) shapes.set(name, samples);
      const doc: Doc = {
        data: body.data,
        hash: body.hash,
        dirty: false,
        conflict: false,
        revision: 0,
        shapes,
        stale: new Set(previous?.stale),
      };
      if (previous?.hash) doc.stale.add(previous.hash);
      this.docs.set(id, doc);
    } catch (error) {
      this.docs.set(id, {
        error: (error as Error).message,
        shapes,
        stale: new Set(previous?.stale),
        hash: previous?.hash,
        dirty: false,
        conflict: false,
        revision: 0,
      });
    }
    this.chrome.notify();
    this.data.notify();
  }

  markDirty() {
    const doc = this.activeDoc;
    if (!doc) return;
    doc.revision++;
    doc.dirty = true;
    this.status = {
      message: `Unsaved changes in ${this.fileNames(this.dirtyIds())}`,
      tone: undefined,
    };
    this.chrome.notify();
    this.data.notify();
  }

  async save(prune: (data: JsonObject, stats: { removed: number }) => void) {
    if (this.saving || !this.dirtyIds().length) return;
    this.saving = true;
    this.setStatus("Saving...");
    const stats = { removed: 0 };
    try {
      for (const id of this.dirtyIds()) {
        const doc = this.docs.get(id)!;
        const pruned = stats.removed;
        prune(doc.data!, stats);
        // Entries pruned from the data must leave the form too, or edits typed into them while
        // saving would be lost.
        if (stats.removed > pruned && id === this.active) this.rebuild({ keepScroll: true });
        const revision = doc.revision;
        const response = await fetch(api(id), {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ data: doc.data, baseHash: doc.hash }),
        });
        if (response.status === 409) doc.conflict = true;
        const body = await json<{ hash: string }>(response);
        if (doc.hash) doc.stale.add(doc.hash);
        doc.hash = body.hash;
        // Only the version that was sent is saved; anything typed while the request was pending
        // stays unsaved.
        if (doc.revision === revision) doc.dirty = false;
      }
      const removed = stats.removed
        ? ` Removed ${stats.removed} empty ${stats.removed === 1 ? "entry" : "entries"}.`
        : "";
      const pending = this.dirtyIds();
      this.status = pending.length
        ? {
            message: `Saved.${removed} Edits made while saving are not saved yet: ${this.fileNames(pending)}.`,
            tone: undefined,
          }
        : { message: `Saved.${removed} The preview is rebuilding.`, tone: "success" };
    } catch (error) {
      this.status = { message: `Save failed: ${(error as Error).message}`, tone: "error" };
    } finally {
      this.saving = false;
      this.chrome.notify();
      this.data.notify();
    }
  }

  async discard() {
    const dirty = this.dirtyIds();
    if (!dirty.length || !confirm(`Discard unsaved changes to ${this.fileNames(dirty)}?`)) return;
    await Promise.all(dirty.map((id) => this.loadDocument(id)));
    this.rebuild({ keepScroll: true });
    this.setStatus("Changes discarded.");
  }

  selectTab(id: DocId) {
    if (id === this.active) return;
    this.active = id;
    history.replaceState(null, "", id === "profile" ? "?file=profile" : location.pathname);
    this.follow = null;
    this.rebuild();
    this.marks.notify();
    window.scrollTo(0, 0);
  }

  async reloadFromDisk(id: DocId) {
    await this.loadDocument(id);
    if (id === this.active) this.rebuild({ keepScroll: true });
    this.setStatus(`Reloaded ${this.files[id]} from disk.`);
  }

  async keepEdits(id: DocId) {
    const doc = this.docs.get(id);
    if (!doc) return;
    try {
      const body = await json<{ hash: string }>(await fetch(api(id)));
      if (doc.hash) doc.stale.add(doc.hash);
      doc.hash = body.hash;
      doc.conflict = false;
      doc.dirty = true;
      this.setStatus(`Your edits will replace ${this.files[id]} on disk when you save.`);
    } catch (error) {
      this.setStatus(`Could not read ${this.files[id]}: ${(error as Error).message}`, "error");
    }
    this.data.notify();
  }

  /** Reloads documents changed on disk, or flags a conflict when they have unsaved edits. */
  async syncWithDisk(sources: SourceStatus[] = []) {
    for (const source of sources) {
      const id = source.id as DocId;
      const doc = this.docs.get(id);
      if (!doc || !source.hash || this.saving || this.#syncing.has(id)) continue;
      if (source.hash === doc.hash || doc.stale.has(source.hash)) continue;
      if (doc.error || !doc.dirty) {
        this.#syncing.add(id);
        try {
          await this.loadDocument(id);
        } finally {
          this.#syncing.delete(id);
        }
        if (id === this.active) this.rebuild({ keepScroll: true });
        if (!this.docs.get(id)?.error)
          this.announce(`Reloaded ${this.files[id]} after a change on disk.`);
      } else if (!doc.conflict) {
        doc.conflict = true;
        this.chrome.notify();
      }
    }
  }

  /** The scroll position a rebuild asked to keep, once. */
  takeRestoreScroll(): number | undefined {
    const scroll = this.restoreScroll;
    this.restoreScroll = undefined;
    return scroll;
  }

  setAnnouncer(node: HTMLElement | null) {
    this.announcer = node;
  }

  /** Asks the JSON pane to scroll to the followed value again, as after changing its view. */
  rescrollFollow() {
    if (this.follow) this.follow.scroll = true;
  }

  /** Records that the JSON pane scrolled to the followed value, and until when it may retry. */
  followScrolled(settleUntil?: number) {
    if (!this.follow) return;
    this.follow.scroll = false;
    if (settleUntil !== undefined) this.follow.settleUntil = settleUntil;
  }

  setCollapsed(key: Key, collapse: boolean) {
    this.collapsed[this.active][collapse ? "add" : "delete"](String(key));
    try {
      localStorage.setItem(
        collapsedStorageKey,
        JSON.stringify(
          Object.fromEntries(Object.entries(this.collapsed).map(([id, keys]) => [id, [...keys]])),
        ),
      );
    } catch {
      // Not persisting the choice is fine.
    }
    this.sections.notify();
  }

  isCollapsed(key: Key): boolean {
    return this.collapsed[this.active].has(String(key));
  }

  #pathFor(anchor: Anchor | null): Path | null {
    const data = this.activeDoc?.data;
    const base = anchor && data ? pathOf(data, anchor.parent) : null;
    return base ? [...base, anchor!.key] : null;
  }

  followAnchor(anchor: Anchor) {
    const path = this.#pathFor(anchor);
    if (!path) return;
    this.follow = { path, scroll: true };
    this.marks.notify();
  }

  #hoverAnchor: Anchor | null = null;
  setHover(anchor: Anchor | null) {
    const previous = this.#hoverAnchor;
    if (
      anchor === previous ||
      (anchor && previous && anchor.parent === previous.parent && anchor.key === previous.key)
    )
      return;
    this.#hoverAnchor = anchor;
    const path = this.#pathFor(anchor);
    this.hover = path ? { path } : null;
    this.marks.notify();
  }
}
