// Dev mode only: applies changes to these pages, and reloads after the server restarts.
// Stylesheets are swapped in place. Other changes reload the page, but never while canReload()
// is false, so unsaved edits aren't lost; call retry() once it may have become true.
/**
 * @param {EventSource} events
 * @param {{ canReload?: () => boolean, onBlocked?: () => void }} [options]
 */
export function liveReload(events, { canReload = () => true, onBlocked = () => {} } = {}) {
  let instance;
  let pending = false;

  function reload() {
    if (canReload()) {
      location.reload();
      return;
    }
    if (!pending) onBlocked();
    pending = true;
  }

  function swapStyles() {
    for (const link of /** @type {NodeListOf<HTMLLinkElement>} */ (
      document.querySelectorAll('link[rel="stylesheet"]')
    )) {
      const url = new URL(link.href);
      if (url.origin !== location.origin) continue;
      url.searchParams.set("v", String(Date.now()));
      const next = /** @type {HTMLLinkElement} */ (link.cloneNode());
      next.href = url.href;
      next.addEventListener("load", () => link.remove(), { once: true });
      link.after(next);
    }
  }

  events.addEventListener("message", (event) => {
    const next = JSON.parse(event.data).instance;
    if (!next) return;
    if (instance && next !== instance) reload();
    instance = next;
  });
  events.addEventListener("reload", (event) => {
    const { files } = JSON.parse(event.data);
    if (files.length && files.every((file) => file.endsWith(".css"))) swapStyles();
    else reload();
  });

  return {
    retry() {
      if (pending && canReload()) location.reload();
    },
  };
}
