import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Dashboard } from "./Dashboard.tsx";

const root = document.getElementById("dashboard");
if (!root) throw new Error("The dashboard page has no #dashboard element.");
const standalone = Object.hasOwn(document.documentElement.dataset, "standalone");
createRoot(root).render(
  <StrictMode>
    <Dashboard standalone={standalone} />
  </StrictMode>,
);
