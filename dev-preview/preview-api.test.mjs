import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { handlePreviewApi } from "./preview-api.mjs";

async function serve(t, preview) {
  const server = createServer((request, response) => {
    handlePreviewApi("/p", request, response, preview).then((handled) => {
      if (!handled) response.writeHead(404).end();
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(undefined)));
  t.after(() => server.close());
  const { port } = /** @type {import("node:net").AddressInfo} */ (server.address());
  const base = `http://127.0.0.1:${port}`;
  const send = (method, url, body, origin = base) =>
    fetch(`${base}/p/api/preview${url}`, {
      method,
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify(body),
    });
  return { base, send };
}

function controller(render) {
  const state = {
    theme: "jsonresume-theme-pico",
    themes: [
      { id: "jsonresume-theme-even", label: "Even" },
      { id: "jsonresume-theme-pico", label: "Pico" },
    ],
    documentIds: ["resume"],
    getTheme: () => state.theme,
    setTheme(theme) {
      state.theme = theme;
    },
    render,
  };
  return state;
}

test("lists themes, switches them, and renders unsaved edits with the active theme", async (t) => {
  const preview = controller(async (documents, theme) => `${theme}:${documents.resume.name}`);
  const { base, send } = await serve(t, preview);

  assert.deepEqual(await (await fetch(`${base}/p/api/preview`)).json(), {
    themes: preview.themes,
    theme: "jsonresume-theme-pico",
    live: true,
  });

  const switched = await send("PUT", "/theme", { theme: "jsonresume-theme-even" });
  assert.equal(switched.status, 200);
  assert.equal(preview.theme, "jsonresume-theme-even");
  assert.equal((await send("PUT", "/theme", { theme: "jsonresume-theme-other" })).status, 400);
  assert.equal(preview.theme, "jsonresume-theme-even", "unknown themes are rejected");

  const rendered = await send("POST", "", { documents: { resume: { name: "Alex" } } });
  assert.deepEqual(await rendered.json(), { html: "jsonresume-theme-even:Alex" });
  for (const documents of [{}, { profile: {} }, { resume: [] }, undefined]) {
    assert.equal((await send("POST", "", { documents })).status, 400);
  }
});

test("only same-origin requests can switch themes or render", async (t) => {
  const preview = controller(async () => "html");
  const { send } = await serve(t, preview);
  const elsewhere = "https://example.com";
  assert.equal(
    (await send("PUT", "/theme", { theme: "jsonresume-theme-even" }, elsewhere)).status,
    403,
  );
  assert.equal((await send("POST", "", { documents: { resume: {} } }, elsewhere)).status, 403);
  assert.equal(preview.theme, "jsonresume-theme-pico");
});

test("reports render failures and integrations without a live renderer", async (t) => {
  const failing = await serve(
    t,
    controller(async () => {
      throw new Error("bad date");
    }),
  );
  const failed = await failing.send("POST", "", { documents: { resume: {} } });
  assert.equal(failed.status, 422);
  assert.match((await failed.json()).error, /bad date/);

  const saved = await serve(t, controller(undefined));
  assert.equal((await (await fetch(`${saved.base}/p/api/preview`)).json()).live, false);
  assert.equal((await saved.send("POST", "", { documents: { resume: {} } })).status, 404);
});
