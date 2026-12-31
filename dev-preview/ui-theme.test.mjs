import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const script = await readFile(new URL("./ui-theme.js", import.meta.url), "utf8");

function setup(saved, dark = false, popover = false) {
  const listeners = {};
  const system = { matches: dark, addEventListener: (name, fn) => (listeners.system = fn) };
  class Element {
    constructor() {
      this.events = {};
      this.attributes = {};
      this.children = [];
      this.dataset = {};
      this.style = {};
      this.offsetWidth = 128;
      this.offsetHeight = 120;
    }
    setAttribute(name, value) {
      this.attributes[name] = value;
    }
    addEventListener(name, fn) {
      this.events[name] = fn;
    }
    dispatchEvent(event) {
      this.events[event.type]?.(event);
    }
    append(...children) {
      this.children.push(...children);
    }
    focus() {
      document.activeElement = this;
    }
    matches() {
      return Boolean(this.open);
    }
    showPopover() {
      this.open = true;
      this.events.beforetoggle?.({ newState: "open" });
    }
    hidePopover() {
      this.open = false;
      this.events.beforetoggle?.({ newState: "closed" });
    }
    getBoundingClientRect() {
      return { top: 500, bottom: 530, right: 400 };
    }
  }
  /** @type {any} */
  const select = new Element();
  select.parentElement = new Element();
  const document = {
    documentElement: { dataset: {} },
    querySelector: () => select,
    createElement: () => new Element(),
    addEventListener: (name, fn) => (listeners.ready = fn),
  };
  const localStorage = {
    getItem: () => saved,
    setItem: (key, value) => (saved = value),
  };
  vm.runInNewContext(script, {
    document,
    localStorage,
    matchMedia: () => system,
    window: { innerWidth: 800, addEventListener: (name, fn) => (listeners[name] = fn) },
    HTMLElement: popover ? Element : undefined,
    Event: class {
      constructor(type) {
        this.type = type;
      }
    },
    console,
  });
  listeners.ready();
  return { document, select, system, listeners, stored: () => saved };
}

test("native theme select chooses and saves the appearance", () => {
  const { document, select, stored } = setup(null, true);
  assert.equal(document.documentElement.dataset.theme, "dark");
  assert.equal(select.value, "auto");
  assert.equal(select.disabled, false);
  select.value = "light";
  select.dispatchEvent({ type: "change" });
  assert.equal(document.documentElement.dataset.theme, "light");
  assert.equal(stored(), "light");
  select.value = "dark";
  select.dispatchEvent({ type: "change" });
  assert.equal(document.documentElement.dataset.theme, "dark");
  select.value = "auto";
  select.dispatchEvent({ type: "change" });
  assert.equal(stored(), "auto");
});

test("enhanced theme menu supports keyboard selection and Escape", () => {
  const { document, select, stored } = setup("light", false, true);
  const [trigger, panel] = select.parentElement.children;
  const [auto, light, dark] = panel.children;
  const key = (key) => ({ key, preventDefault() {}, stopPropagation() {} });
  assert.equal(select.hidden, true);
  assert.equal(light.attributes["aria-checked"], "true");
  trigger.events.keydown(key("ArrowDown"));
  assert.equal(trigger.attributes["aria-expanded"], "true");
  assert.equal(document.activeElement, light);
  assert.equal(panel.style.top, "376px");
  panel.events.keydown(key("ArrowDown"));
  assert.equal(document.activeElement, dark);
  dark.events.click();
  assert.equal(stored(), "dark");
  assert.equal(dark.attributes["aria-checked"], "true");
  assert.equal(trigger.attributes["aria-expanded"], "false");
  assert.equal(document.activeElement, trigger);
  trigger.events.keydown(key("ArrowDown"));
  panel.events.keydown(key("Home"));
  assert.equal(document.activeElement, auto);
  panel.events.keydown(key("d"));
  assert.equal(document.activeElement, dark);
  panel.events.keydown(key("Escape"));
  assert.equal(document.activeElement, trigger);
  assert.equal(panel.open, false);
  trigger.events.keydown(key("ArrowDown"));
  panel.events.keydown(key("Tab"));
  assert.equal(document.activeElement, trigger);
  assert.equal(panel.open, false);
});

test("system changes apply only in auto and saved preferences sync across tabs", () => {
  const { document, system, listeners } = setup("light", true);
  assert.equal(document.documentElement.dataset.theme, "light");
  system.matches = false;
  listeners.system();
  assert.equal(document.documentElement.dataset.theme, "light");
  listeners.storage({ key: "jsonresume-preview-ui-theme", newValue: "dark" });
  assert.equal(document.documentElement.dataset.theme, "dark");
  listeners.storage({ key: "jsonresume-preview-ui-theme", newValue: null });
  assert.equal(document.documentElement.dataset.theme, "light");
  system.matches = true;
  listeners.system();
  assert.equal(document.documentElement.dataset.theme, "dark");
});
