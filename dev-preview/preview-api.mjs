import { assertLocalRequest, HttpError, readBody, send } from "./documents.mjs";

/**
 * Serves the editor's preview API under `${prefix}/api/preview`:
 * - `GET` returns the available themes, the active theme and whether unsaved edits can be rendered.
 * - `PUT /theme` with `{ theme }` switches the active theme.
 * - `POST` with `{ documents }`, mapping document ids to data, renders unsaved edits to `{ html }`.
 *
 * @param {string} prefix
 * @param {import("node:http").IncomingMessage} request
 * @param {import("node:http").ServerResponse} response
 * @param {{
 *   themes: { id: string, label: string }[],
 *   documentIds: string[],
 *   getTheme: () => string | undefined,
 *   setTheme: (theme: string) => void,
 *   render?: (documents: Record<string, unknown>, theme: string | undefined) => Promise<string>,
 * }} preview
 * @returns {Promise<boolean>} Whether the request was for this API.
 */
export async function handlePreviewApi(prefix, request, response, preview) {
  const pathname = request.url.split("?", 1)[0];
  const match = pathname.match(new RegExp(`^${prefix}/api/preview(/theme)?$`));
  if (!match) return false;
  try {
    assertLocalRequest(request);
    if (match[1]) {
      if (request.method !== "PUT") throw new HttpError(405, "Method not allowed.");
      const { theme } = await readBody(request);
      if (!preview.themes.some(({ id }) => id === theme))
        throw new HttpError(400, "Unknown theme.");
      preview.setTheme(theme);
      send(response, 200, { theme });
    } else if (request.method === "GET") {
      send(response, 200, {
        themes: preview.themes,
        theme: preview.getTheme(),
        live: Boolean(preview.render),
      });
    } else if (request.method === "POST") {
      if (!preview.render) throw new HttpError(404, "Live preview is not available.");
      const { documents } = await readBody(request);
      const entries = Object.entries(documents ?? {});
      if (
        !entries.length ||
        entries.some(
          ([id, data]) =>
            !preview.documentIds.includes(id) ||
            !data ||
            typeof data !== "object" ||
            Array.isArray(data),
        )
      )
        throw new HttpError(400, "Send the documents to render as JSON objects.");
      let html;
      try {
        html = await preview.render(Object.fromEntries(entries), preview.getTheme());
      } catch (error) {
        throw new HttpError(422, `The theme could not render this resume: ${error.message}`);
      }
      send(response, 200, { html: String(html) });
    } else throw new HttpError(405, "Method not allowed.");
  } catch (error) {
    send(response, error.status ?? 500, {
      error: error.status ? error.message : `Unexpected error: ${error.message}`,
    });
  }
  return true;
}
