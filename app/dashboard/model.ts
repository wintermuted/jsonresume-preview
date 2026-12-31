import type { Freshness, Failure, Phase, SourceSection, Stage } from "../types.ts";

export const phaseLabels: Record<Phase, string> = {
  queued: "Queued",
  html: "Rendering HTML",
  downloads: "Generating downloads",
  ready: "Up to date",
  failed: "Render failed",
};

export function stageStatus(
  output: Freshness,
  stage: Stage,
  phase: Phase,
  failure: Failure | undefined,
): string {
  if (output === "current") return "Up to date";
  const suffix = output === "previous" ? " · Last successful output available" : "";
  if (phase === stage) return `Rendering${suffix}`;
  if (failure?.stage === stage) return `Failed${suffix}`;
  if (failure?.stage === "html" && stage === "downloads") return `Waiting for valid HTML${suffix}`;
  return `Queued${suffix}`;
}

export function outputStatus(html: Freshness, downloads: Freshness, standalone: boolean): string {
  if (html === "unavailable") return "Links appear after the first successful render.";
  if (standalone) return "";
  if (downloads === "unavailable")
    return "HTML is available. Downloads appear after the first successful PDF and Word export.";
  if (downloads === "previous") return "Downloads are from the last successful export.";
  return "";
}

const sizeFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

export function formatSize(bytes: number): string {
  const units = ["bytes", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${sizeFormat.format(value)} ${units[unit]}`;
}

export function schemaLabel(schema: { name: string; version?: string } | undefined): string {
  return schema ? [schema.name, schema.version].filter(Boolean).join(" ") : "Unknown";
}

export function sectionContents(section: SourceSection): string {
  const count = section.count ?? 0;
  if (section.type === "folder") return `${count} ${count === 1 ? "file" : "files"}`;
  if (section.type === "list") return `${count} ${count === 1 ? "entry" : "entries"}`;
  if (section.type === "object") return "Object";
  if (section.type === "string") return "Text";
  return section.type;
}
