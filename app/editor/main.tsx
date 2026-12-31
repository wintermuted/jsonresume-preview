import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Editor } from "./Editor.tsx";
import { EditorStore } from "./store.ts";

const root = document.getElementById("editor-root");
if (!root) throw new Error("The editor page has no #editor-root element.");
const store = new EditorStore({
  standalone: Object.hasOwn(document.documentElement.dataset, "standalone"),
  search: location.search,
});
createRoot(root).render(
  <StrictMode>
    <Editor store={store} />
  </StrictMode>,
);
