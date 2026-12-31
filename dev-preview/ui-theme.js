(() => {
  const key = "jsonresume-preview-ui-theme";
  const themes = ["auto", "light", "dark"];
  const system = matchMedia("(prefers-color-scheme: dark)");
  const choices = [
    {
      value: "auto",
      label: "Auto",
      icon: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
    },
    {
      value: "light",
      label: "Light",
      icon: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
    },
    {
      value: "dark",
      label: "Dark",
      icon: '<path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z"/>',
    },
  ];
  let choice = "auto";
  let updateMenu = () => {};
  try {
    const saved = localStorage.getItem(key);
    if (themes.includes(saved)) choice = saved;
  } catch (error) {
    console.warn("Could not read the theme preference:", error);
  }

  function apply() {
    document.documentElement.dataset.theme =
      choice === "auto" ? (system.matches ? "dark" : "light") : choice;
    const select = document.querySelector("[data-theme-select]");
    if (select) select.value = choice;
    updateMenu();
  }

  apply();
  system.addEventListener("change", apply);
  window.addEventListener("storage", (event) => {
    if (event.key !== key) return;
    choice = themes.includes(event.newValue) ? event.newValue : "auto";
    apply();
  });
  document.addEventListener("DOMContentLoaded", () => {
    const select = document.querySelector("[data-theme-select]");
    if (!select) return;
    apply();
    select.disabled = false;
    select.addEventListener("change", () => {
      choice = select.value;
      try {
        localStorage.setItem(key, choice);
      } catch (error) {
        console.warn("Could not save the theme preference:", error);
      }
      apply();
    });

    if (typeof HTMLElement === "undefined" || !HTMLElement.prototype.showPopover) return;

    const icon = (path) =>
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "theme-trigger";
    trigger.setAttribute("aria-haspopup", "menu");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-controls", "site-theme-menu");
    const panel = document.createElement("div");
    panel.id = "site-theme-menu";
    panel.className = "theme-menu";
    panel.setAttribute("role", "menu");
    panel.setAttribute("aria-label", "Theme");
    panel.setAttribute("popover", "auto");
    const items = choices.map(({ value, label, icon: path }) => {
      const item = document.createElement("button");
      item.type = "button";
      item.tabIndex = -1;
      item.dataset.value = value;
      item.setAttribute("role", "menuitemradio");
      item.innerHTML = `${icon(path)}<span>${label}</span>`;
      item.addEventListener("click", () => {
        select.value = value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
        panel.hidePopover();
        trigger.focus();
      });
      panel.append(item);
      return item;
    });
    updateMenu = () => {
      const selected = choices.find((item) => item.value === choice);
      trigger.innerHTML = `${icon(selected.icon)}<span>${selected.label}</span><svg class="theme-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>`;
      trigger.setAttribute("aria-label", `Theme: ${selected.label}`);
      for (const item of items)
        item.setAttribute("aria-checked", String(item.dataset.value === choice));
    };
    function open(last = false) {
      panel.showPopover();
      const bounds = trigger.getBoundingClientRect();
      panel.style.left = `${Math.max(8, Math.min(bounds.right - panel.offsetWidth, window.innerWidth - panel.offsetWidth - 8))}px`;
      panel.style.top = `${bounds.top >= panel.offsetHeight + 8 ? bounds.top - panel.offsetHeight - 4 : bounds.bottom + 4}px`;
      (last
        ? items[items.length - 1]
        : items.find((item) => item.dataset.value === choice)
      ).focus();
    }
    trigger.addEventListener("click", () => {
      if (panel.matches(":popover-open")) panel.hidePopover();
      else open();
    });
    trigger.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      open(event.key === "ArrowUp");
    });
    panel.addEventListener("keydown", (event) => {
      const index = items.indexOf(document.activeElement);
      const next = {
        ArrowDown: items[(index + 1) % items.length],
        ArrowUp: items[(index - 1 + items.length) % items.length],
        Home: items[0],
        End: items[items.length - 1],
      }[event.key];
      if (next) {
        event.preventDefault();
        next.focus();
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        panel.hidePopover();
        trigger.focus();
      } else if (event.key === "Tab") {
        panel.hidePopover();
        trigger.focus();
      } else if (event.key.length === 1 && event.key !== " ") {
        const match = items.find((item) => item.dataset.value.startsWith(event.key.toLowerCase()));
        if (match) {
          event.preventDefault();
          match.focus();
        }
      }
    });
    panel.addEventListener("beforetoggle", (event) => {
      trigger.setAttribute("aria-expanded", String(event.newState === "open"));
    });
    const close = () => {
      if (panel.matches(":popover-open")) panel.hidePopover();
    };
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, { capture: true, passive: true });
    select.hidden = true;
    select.parentElement.append(trigger, panel);
    updateMenu();
  });
})();
