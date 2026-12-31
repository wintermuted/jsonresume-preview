// Shared setup for component tests. Import it before React or Testing Library, so they find the
// DOM that happy-dom installs as globals.
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { after } from "node:test";

GlobalRegistrator.register({
  url: "http://127.0.0.1:5173/edit",
  width: 1600,
  height: 1000,
  // The Preview pane's frames start at about:blank; happy-dom reports an error unless it can load it.
  settings: { enableIframePageLoading: true },
});
// Tells React that tests wrap updates in act(), which Testing Library does.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** Stands in for the server's event stream, so a test can send build and disk-change states. */
export class FakeEventSource extends EventTarget {
  static latest: FakeEventSource | undefined;
  readonly url: string;

  constructor(url: string) {
    super();
    this.url = url;
    FakeEventSource.latest = this;
  }

  close() {}

  send(state: unknown) {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(state) }));
  }
}
Object.assign(globalThis, { EventSource: FakeEventSource });

// happy-dom's window keeps timers and frames alive, which would hold the test process open.
after(() => GlobalRegistrator.unregister());

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/**
 * An in-memory version of the documents API, installed as `fetch`. Each document's hash changes
 * whenever it's written, by the editor or by `writeOnDisk`.
 */
export function fakeServer(files: Record<string, unknown>) {
  const documents = new Map(
    Object.entries(files).map(([id, data]) => [id, { data: structuredClone(data), version: 1 }]),
  );
  const hash = (id: string) => `${id}-${documents.get(id)!.version}`;
  const saves: { id: string; data: unknown }[] = [];

  globalThis.fetch = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input), location.href);
    const method = init.method ?? "GET";
    const id = url.pathname.match(/^\/__resume-preview\/api\/documents\/(\w+)$/)?.[1];
    const document = id ? documents.get(id) : undefined;
    if (id && document && method === "GET")
      return reply(200, {
        data: structuredClone(document.data),
        hash: hash(id),
        path: `${id}.json`,
      });
    if (id && document && method === "PUT") {
      const body = JSON.parse(String(init.body));
      if (body.baseHash !== hash(id))
        return reply(409, { error: `${id}.json changed on disk since it was loaded.` });
      document.data = body.data;
      document.version++;
      saves.push({ id, data: body.data });
      return reply(200, { hash: hash(id) });
    }
    if (url.pathname === "/__resume-preview/api/preview")
      return reply(200, { themes: [], live: false });
    return reply(404, { error: `No fake route for ${method} ${url.pathname}` });
  };

  return {
    saves,
    hash,
    /** Changes a file as another program would, and returns its new hash. */
    writeOnDisk(id: string, data: unknown) {
      const document = documents.get(id)!;
      document.data = structuredClone(data);
      document.version++;
      return hash(id);
    },
  };
}
