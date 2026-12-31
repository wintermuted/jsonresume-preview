// Prepares theme HTML for the sandboxed Preview frame (ADR 0002).

// Opens links in a new tab, restores the scroll position across re-renders, and tells the editor
// when the page has loaded, so the editor knows the load event came from this render.
// Sandboxed frames can't use Web Storage, so the shim gives themes an in-memory stand-in that the
// editor keeps across re-renders, and never writes to the editor's own storage.
export function withPreviewShim(
  html: string,
  scroll: number,
  load: number,
  storage: Record<string, string>,
): string {
  const seed = JSON.stringify(storage).replace(/</g, "\\u003c");
  const shim =
    '<base target="_blank"><script>(() => {' +
    'const post = () => parent.postMessage({ resumePreviewScroll: scrollY }, "*");' +
    `const data = ${seed};` +
    'const save = () => parent.postMessage({ resumePreviewStorage: data }, "*");' +
    "const storage = {" +
    "get length() { return Object.keys(data).length; }," +
    "key: (i) => Object.keys(data)[i] ?? null," +
    "getItem: (k) => (Object.hasOwn(data, k) ? data[k] : null)," +
    "setItem: (k, v) => { data[k] = String(v); save(); }," +
    "removeItem: (k) => { delete data[k]; save(); }," +
    "clear: () => { for (const k in data) delete data[k]; save(); } };" +
    'for (const name of ["localStorage", "sessionStorage"]) {' +
    "try { Object.defineProperty(window, name, { value: storage, configurable: true }); } catch {} }" +
    `const target = ${Math.round(scroll)};` +
    'addEventListener("DOMContentLoaded", () => {' +
    "scrollTo(0, target);" +
    `parent.postMessage({ resumePreviewLoaded: ${load} }, "*");` +
    "post(); });" +
    // Images and fonts can still change the page height after the swap.
    'addEventListener("load", () => { if (scrollY < target) scrollTo(0, target); });' +
    'addEventListener("scroll", post, { passive: true });' +
    "})();</script>";
  const page = deferRemoteStyles(html);
  const anchor = page.match(/<head[^>]*>/i) ?? page.match(/<html[^>]*>/i);
  if (!anchor || anchor.index === undefined) return shim + page;
  const at = anchor.index + anchor[0].length;
  return page.slice(0, at) + shim + page.slice(at);
}

// A theme's remote stylesheets, such as web fonts, would otherwise block the preview from showing
// anything until they load, which can take minutes when the network stalls.
export function deferRemoteStyles(html: string): string {
  return html.replace(/<link\b[^>]*>/gi, (tag) =>
    /\brel\s*=\s*["']?stylesheet\b/i.test(tag) &&
    /\bhref\s*=\s*["']?(?:https?:)?\/\//i.test(tag) &&
    !/\b(?:media|onload)\s*=/i.test(tag)
      ? tag.replace(/\s*\/?>$/, ` media="print" onload="this.media='all'">`)
      : tag,
  );
}

/** Keeps a theme's stored strings, up to 64 KB, from a frame's storage message. */
export function acceptPreviewStorage(stored: unknown): Record<string, string> | undefined {
  if (!stored || typeof stored !== "object") return undefined;
  const entries = Object.entries(stored).filter(([, value]) => typeof value === "string");
  return JSON.stringify(entries).length <= 64 * 1024 ? Object.fromEntries(entries) : undefined;
}
