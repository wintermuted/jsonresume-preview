import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, watch } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { editableDocuments, handleDocumentsApi } from "./dev-preview/documents.mjs";
import { handlePreviewApi } from "./dev-preview/preview-api.mjs";
import { describeSources } from "./dev-preview/sources.mjs";

const theme = createRequire(import.meta.url);
const dashboardPrefix = "/__resume-preview";
const longHtmlFilename = "resume-long.html";
const legacyLongHtmlFilename = "long-form.html";
// The React pages, built from app/ by `npm run app:build`.
const appPrefix = `${dashboardPrefix}/app/`;
const appDirectory = fileURLToPath(new URL("./dist/app/", import.meta.url));
const appTypes = new Map([
  [".js", "text/javascript"],
  [".css", "text/css"],
  [".svg", "image/svg+xml"],
]);

async function hasOutputFile(directory, filename) {
  try {
    return (await stat(path.join(directory, filename))).isFile();
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

export async function startPreview(options) {
  const preview = await createPreview(options);
  let server;
  const close = async () => {
    await preview.dispose();
    await server?.close();
  };
  try {
    server = await createServer(preview.config);
    for (const signal of ["SIGINT", "SIGTERM"]) {
      process.once(signal, () =>
        close().catch((error) => {
          console.error(error);
          process.exitCode = 1;
        }),
      );
    }
    await server.listen();
    const [url] = server.resolvedUrls?.local ?? [];
    console.log(
      `JSON Resume Editor\n  Local:   ${url ?? `http://127.0.0.1:${server.config.server.port}/`}`,
    );
    preview.start();
  } catch (error) {
    await close();
    throw error;
  }
}

/** The same server as a Vite config, for running it with the `vite` command (`vite.config.mjs`). */
export async function previewConfig(options) {
  const preview = await createPreview(options);
  const { plugins, server, ...config } = preview.config;
  let stop;
  return {
    ...config,
    plugins: [
      ...plugins,
      {
        name: "local-resume-preview-cli",
        // Returned from a hook so that flags such as `--host` can't widen these.
        config: () => ({
          server: {
            ...server,
            // Watching lets Vite restart when the server's own code changes.
            watch: { ignored: [`${config.root.replaceAll("\\", "/")}/**`] },
          },
        }),
        configureServer(vite) {
          stop = () => vite.close().finally(() => process.exit());
          process.once("SIGINT", stop);
          preview.start();
        },
        async closeBundle() {
          process.off("SIGINT", stop);
          await preview.dispose();
        },
      },
    ],
  };
}

async function createPreview({
  root,
  documents,
  watchDirectories,
  renderOutput,
  renderPreview,
  themes = [],
  theme: initialTheme,
  standalone = false,
  dev = false,
}) {
  if (initialTheme !== undefined && !themes.some(({ id }) => id === initialTheme))
    throw new Error(`Unknown theme ${initialTheme}.`);
  let activeTheme = initialTheme ?? themes[0]?.id;
  const dashboardFiles = await Promise.all(
    [
      ["/", "text/html", new URL("./dev-preview/home.html", import.meta.url)],
      ["/dashboard", "text/html", new URL("./dev-preview/dashboard.html", import.meta.url)],
      ["/edit", "text/html", new URL("./dev-preview/editor.html", import.meta.url)],
      ["/docs", "text/html", new URL("./dev-preview/docs.html", import.meta.url)],
      [
        `${dashboardPrefix}/favicon.svg`,
        "image/svg+xml",
        new URL("./dev-preview/favicon.svg", import.meta.url),
      ],
      ...[
        "dashboard.css",
        "docs.css",
        "editor.css",
        "editor.js",
        "footer.css",
        "nav.css",
        "pages.css",
        "pages.js",
        "product.css",
        "ui-theme.js",
        "json-spans.mjs",
        "live-reload.mjs",
        "resume-schema.mjs",
      ].map((file) => [
        `${dashboardPrefix}/${file}`,
        file.endsWith(".css") ? "text/css" : "text/javascript",
        new URL(`./dev-preview/${file}`, import.meta.url),
      ]),
      ...[
        "tokens.css",
        "base.css",
        "components/badge.css",
        "components/button.css",
        "components/tab-bar.css",
        "components/side-nav.css",
      ].map((file) => [
        `${dashboardPrefix}/theme/${path.posix.basename(file)}`,
        "text/css",
        theme.resolve(`@wintermuted/ui-theme/styles/${file}`),
      ]),
    ].map(
      /** @returns {Promise<[string | URL, { type: string | URL, read: () => Promise<string | Buffer> }]>} */ async ([
        route,
        type,
        file,
      ]) => {
        const read = async () => {
          const body = await readFile(file);
          if (type !== "text/html") return body;
          let html = body.toString();
          // Pages include the fragments they share with the project site, such as the docs.
          const includes = [...html.matchAll(/<!-- include ([a-z-]+) -->/g)];
          for (const [marker, name] of includes) {
            const fragment = await readFile(new URL(`./dev-preview/${name}.html`, import.meta.url));
            html = html.replace(marker, () => fragment.toString());
          }
          return standalone
            ? html.replace('<html lang="en">', '<html lang="en" data-standalone>')
            : html;
        };
        // Outside dev mode, read each file once at startup.
        const body = dev ? undefined : await read();
        return [route, { type, read: dev ? read : async () => body }];
      },
    ),
  );
  const dashboard = new Map(dashboardFiles);
  const appFiles = new Map();
  const dist = standalone ? tmpdir() : path.join(root, "dist");
  await mkdir(dist, { recursive: true });
  const preview = await mkdtemp(path.join(dist, "resume-preview-"));

  let html;
  let downloads;
  let warnedLegacyLongHtml = false;
  let phase = "queued";
  let failure;
  let sources = [];
  let sourcesRevision = 0;
  let revision = 0;
  let timer;
  let running;
  let closing = false;
  let server;
  const watchers = [];
  const streams = new Set();
  // In dev mode, pages reload when this changes, which happens when `node --watch` restarts us.
  const instance = dev ? randomUUID() : undefined;
  let changedAssets = new Set();
  let assetTimer;

  function assetChanged(file) {
    changedAssets.add(file);
    clearTimeout(assetTimer);
    assetTimer = setTimeout(() => {
      const event = `event: reload\ndata: ${JSON.stringify({ files: [...changedAssets] })}\n\n`;
      changedAssets = new Set();
      for (const stream of streams) stream.write(event);
    }, 100);
  }

  function statusEvent() {
    const freshness = (output) =>
      !output ? "unavailable" : output.revision === revision ? "current" : "previous";
    return `data: ${JSON.stringify({ phase, failure, html: freshness(html), downloads: freshness(downloads), sources, theme: activeTheme, instance })}\n\n`;
  }

  function broadcast() {
    const event = statusEvent();
    for (const stream of streams) stream.write(event);
  }

  function publishStatus(nextPhase, error) {
    phase = nextPhase;
    failure = error;
    broadcast();
  }

  async function refreshSources() {
    const current = ++sourcesRevision;
    try {
      const result = await describeSources(root, standalone ? documents.resume : undefined);
      if (current !== sourcesRevision || closing) return;
      sources = result;
      broadcast();
    } catch (error) {
      server?.config.logger.error(`Could not describe resume sources: ${error.message}`);
    }
  }

  async function readAppFile(pathname) {
    let file;
    try {
      file = path.resolve(appDirectory, decodeURIComponent(pathname.slice(appPrefix.length)));
    } catch {
      return undefined;
    }
    const type = appTypes.get(path.extname(file));
    if (!type || !file.startsWith(appDirectory)) return undefined;
    // Outside dev mode, read each file once.
    let body = dev ? undefined : appFiles.get(file);
    if (!body) {
      try {
        body = await readFile(file);
      } catch (error) {
        if (error.code === "ENOENT" || error.code === "EISDIR") return undefined;
        throw error;
      }
      if (!dev) appFiles.set(file, body);
    }
    return { type, body };
  }

  function serveApp(pathname, response, next) {
    readAppFile(pathname)
      .then((file) => {
        if (!file) {
          response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          response.end("Not found. Run npm run app:build if the app isn't built.");
          return;
        }
        response.writeHead(200, {
          "Content-Type": `${file.type}; charset=utf-8`,
          "Cache-Control": "no-store",
        });
        response.end(file.body);
      })
      .catch(next);
  }

  function servePreview(request, response, next) {
    const [pathname] = request.url.split("?", 1);
    if (pathname.startsWith(appPrefix)) {
      serveApp(pathname, response, next);
      return;
    }
    if (pathname === `${dashboardPrefix}/events`) {
      response.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store",
      });
      streams.add(response);
      response.on("close", () => streams.delete(response));
      response.write(statusEvent());
      return;
    }
    const file = dashboard.get(pathname);
    if (file) {
      file
        .read()
        .then((body) => {
          response.writeHead(200, {
            "Content-Type": `${file.type}; charset=utf-8`,
            "Cache-Control": "no-store",
          });
          response.end(body);
        })
        .catch(next);
      return;
    }
    const isLongHtml = pathname === `/${longHtmlFilename}`;
    const isHtml = isLongHtml || pathname === "/short-form.html";
    const isDownload = /^\/(?:long|short)-form\.(?:pdf|docx)$/.test(pathname);
    if (!isHtml && !isDownload && !pathname.startsWith("/assets/")) return next();

    const output = isDownload ? downloads : html;
    if (!output) {
      response.writeHead(503, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      response.end(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Output not available</title>
  <script type="module" src="/@vite/client"></script>
  <h1>Output not available yet</h1><p><a href="/dashboard">Check the render status</a></p></html>`);
      return;
    }
    const outputUrl =
      isLongHtml && output.legacyLongHtml
        ? `/${legacyLongHtmlFilename}${request.url.slice(pathname.length)}`
        : request.url;
    request.url = `/${output.generation}${outputUrl}`;
    if (isHtml || isDownload) response.setHeader("Cache-Control", "no-store");
    next();
  }

  function refresh() {
    server.hot.send({ type: "full-reload", path: "*" });
  }

  async function removeUnused(...generations) {
    for (const generation of new Set(generations)) {
      if (generation && generation !== html?.generation && generation !== downloads?.generation) {
        await rm(path.join(preview, generation), { recursive: true, force: true });
      }
    }
  }

  async function render(current) {
    for (const format of standalone ? ["html"] : ["html", "all"]) {
      if (current !== revision || closing) return;
      const generation = `${current}-${format}`;
      const directory = path.join(preview, generation);
      try {
        await renderOutput({ format, directory, theme: activeTheme });
        if (current !== revision || closing) return;
        const legacyLongHtml =
          !(await hasOutputFile(directory, longHtmlFilename)) &&
          (await hasOutputFile(directory, legacyLongHtmlFilename));
        if (current !== revision || closing) return;
        if (legacyLongHtml && !warnedLegacyLongHtml) {
          warnedLegacyLongHtml = true;
          server.config.logger.warn(
            `Preview output ${legacyLongHtmlFilename} is deprecated. Update renderOutput to write ${longHtmlFilename}.`,
          );
        }

        const previousHtml = html;
        const previousDownloads = downloads;
        html = { generation, revision: current, legacyLongHtml };
        if (format === "all") downloads = html;
        const needsDownloads = format === "html" && !standalone;
        publishStatus(needsDownloads ? "downloads" : "ready");
        server.config.logger.info(
          needsDownloads
            ? "HTML is ready. Generating PDF and Word exports."
            : "Preview is up to date.",
        );
        refresh();
        await removeUnused(previousHtml?.generation, previousDownloads?.generation);
      } catch (error) {
        const detail = error.stderr?.trim() || error.message;
        server.config.logger.error(`Resume ${format} export failed: ${detail}`);
        if (current === revision && !closing) {
          publishStatus("failed", { stage: format === "html" ? "html" : "downloads", detail });
        }
        return;
      } finally {
        await removeUnused(generation);
      }
    }
  }

  function startRender() {
    if (running || closing) return;
    const current = revision;
    publishStatus("html");
    refreshSources();
    running = render(current)
      .catch((error) => {
        server.config.logger.error(`JSON Resume Editor: ${error.message}`);
      })
      .finally(() => {
        running = undefined;
        if (current !== revision && !timer) startRender();
      });
  }

  function scheduleRender() {
    revision++;
    if (phase !== "queued") publishStatus("queued");
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      startRender();
    }, 250);
  }

  async function dispose() {
    if (closing) return;
    closing = true;
    clearTimeout(timer);
    clearTimeout(assetTimer);
    for (const watcher of watchers) watcher.close();
    for (const stream of streams) stream.end();
    await running;
    await rm(preview, { recursive: true, force: true });
  }

  function watchFiles() {
    for (const directory of watchDirectories) {
      // Watch directories rather than individual files so atomic editor saves are picked up.
      const watcher = watch(
        path.resolve(root, directory),
        { recursive: !standalone },
        (_event, file) => {
          if (!standalone || !file || file === documents.resume) scheduleRender();
        },
      );
      watcher.on("error", (error) => {
        server.config.logger.error(`Could not watch ${directory}: ${error.message}`);
        process.exitCode = 1;
        dispose()
          .then(() => server.close())
          .catch(console.error);
      });
      watchers.push(watcher);
    }
    if (dev) {
      const assets = fileURLToPath(new URL("./dev-preview/", import.meta.url));
      const watcher = watch(assets, (_event, file) => {
        if (file && !file.endsWith(".test.mjs")) assetChanged(file.replaceAll("\\", "/"));
      });
      watcher.on("error", (error) => {
        server.config.logger.error(`Could not watch ${assets}: ${error.message}`);
      });
      watchers.push(watcher);
      // Reload after `npm run app:watch` or `npm run dev` rebuilds the React pages.
      mkdirSync(appDirectory, { recursive: true });
      const appWatcher = watch(appDirectory, { recursive: true }, (_event, file) => {
        if (file) assetChanged(`app/${file.replaceAll("\\", "/")}`);
      });
      appWatcher.on("error", (error) => {
        server.config.logger.error(`Could not watch ${appDirectory}: ${error.message}`);
      });
      watchers.push(appWatcher);
    }
  }

  const config = /** @satisfies {import("vite").InlineConfig} */ ({
    root: preview,
    configFile: false,
    envFile: false,
    publicDir: false,
    server: {
      host: "127.0.0.1",
      cors: false,
      watch: null,
      fs: { allow: [preview] },
    },
    plugins: [
      {
        name: "local-resume-preview",
        configureServer(vite) {
          server = vite;
          if (!dev && !existsSync(path.join(appDirectory, "dashboard.js"))) {
            vite.config.logger.warn(
              "The dashboard isn't built. Run npm run app:build in this package's folder.",
            );
          }
          vite.middlewares.use((request, response, next) => {
            handleDocumentsApi(root, dashboardPrefix, request, response, documents)
              .then((handled) => handled || next())
              .catch(next);
          });
          vite.middlewares.use((request, response, next) => {
            handlePreviewApi(dashboardPrefix, request, response, {
              themes: themes.map(({ id, label }) => ({ id, label })),
              documentIds: Object.keys(documents ?? editableDocuments),
              getTheme: () => activeTheme,
              setTheme(theme) {
                if (theme === activeTheme) return;
                activeTheme = theme;
                scheduleRender();
              },
              render: renderPreview
                ? (data, theme) => renderPreview({ documents: data, theme })
                : undefined,
            })
              .then((handled) => handled || next())
              .catch(next);
          });
          vite.middlewares.use(servePreview);
          watchFiles();
        },
      },
    ],
  });
  return { config, start: startRender, dispose };
}
