// The status the server streams from /__resume-preview/events (statusEvent in server.mjs).

export type Phase = "queued" | "html" | "downloads" | "ready" | "failed";
export type Stage = "html" | "downloads";
export type Freshness = "current" | "previous" | "unavailable";
export type OutputName = "long-form" | "short-form";

export interface Failure {
  stage: Stage;
  detail: string;
}

export interface SourceSection {
  name: string;
  type: string;
  count?: number;
  fields: string[];
  references?: { resolved: number; total: number };
}

export interface Source {
  id: string;
  name: string;
  path: string;
  role: string;
  outputs: OutputName[];
  schema?: { name: string; version?: string; url?: string; validator?: string };
  modified?: string;
  size?: number;
  sections: SourceSection[];
  notes: string[];
  error?: string;
}

export interface PreviewStatus {
  phase: Phase;
  failure?: Failure;
  html: Freshness;
  downloads: Freshness;
  sources: Source[];
  theme?: string;
  instance?: string;
}
