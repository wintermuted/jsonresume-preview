import { useState, type MouseEvent, type ReactNode } from "react";
import type { OutputName, Source, SourceSection } from "../types.ts";
import { usePreviewEvents } from "../use-preview-events.ts";
import {
  formatSize,
  outputStatus,
  phaseLabels,
  schemaLabel,
  sectionContents,
  stageStatus,
} from "./model.ts";

export function Dashboard({ standalone }: { standalone: boolean }) {
  const { status, connected } = usePreviewEvents();
  const [errorOpen, setErrorOpen] = useState(true);
  const failure = status?.failure;
  // Expand the error whenever a new failure appears; the reader may collapse it afterwards.
  const hasFailure = Boolean(failure);
  const [hadFailure, setHadFailure] = useState(hasFailure);
  if (hasFailure !== hadFailure) {
    setHadFailure(hasFailure);
    if (hasFailure) setErrorOpen(true);
  }

  const html = status?.html ?? "unavailable";
  const downloads = status?.downloads ?? "unavailable";
  const sources = status?.sources ?? [];
  const outputNames: Record<OutputName, string> = {
    "long-form": standalone ? "Resume" : "Long-form",
    "short-form": "Short-form",
  };

  return (
    <>
      <header>
        <h1>Dashboard</h1>
        <p>
          {standalone ? (
            "Save your JSON Resume file to refresh the live preview."
          ) : (
            <>
              Save a resume file to refresh the previews and regenerate downloads, or{" "}
              <a href="/edit">edit the resume data</a> in a form.
            </>
          )}
        </p>
      </header>

      <section aria-labelledby="compilation">
        <div className="section-heading">
          <h2 id="compilation">Compilation</h2>
          <p id="build-status" className="wm-badge" role="status" data-phase={status?.phase}>
            {status ? phaseLabels[status.phase] : "Connecting"}
          </p>
        </div>
        <dl className="stage-list">
          <div>
            <dt>HTML previews</dt>
            <dd id="html-status">
              {status ? stageStatus(html, "html", status.phase, failure) : "Waiting for the server"}
            </dd>
          </div>
          <div hidden={standalone}>
            <dt>PDF and Word exports</dt>
            <dd id="downloads-status">
              {status
                ? stageStatus(downloads, "downloads", status.phase, failure)
                : "Waiting for the server"}
            </dd>
          </div>
        </dl>
        <p id="connection-status" role="status">
          {connected ? "" : "Status connection lost. Reconnecting to the dev server..."}
        </p>
        <details
          id="render-error"
          hidden={!failure}
          open={errorOpen}
          onToggle={(event) => setErrorOpen(event.currentTarget.open)}
        >
          <summary id="error-title">
            {failure?.stage === "downloads" ? "PDF or Word export error" : "HTML render error"}
          </summary>
          <p>Fix the issue below and save the file to try again.</p>
          <pre id="error-detail">{failure?.detail}</pre>
        </details>
      </section>

      <section aria-labelledby="outputs">
        <div className="section-heading">
          <h2 id="outputs">Outputs</h2>
        </div>
        <p id="output-status" role="status">
          {outputStatus(html, downloads, standalone)}
        </p>
        <OutputRow
          name="long-form"
          title={standalone ? "Resume" : "Long-form resume"}
          label={standalone ? "resume" : "long-form resume"}
          hidden={html === "unavailable"}
          sources={sources}
          downloads={
            downloads === "unavailable"
              ? []
              : [
                  { href: "/long-form.pdf", text: "PDF", label: "long-form PDF" },
                  { href: "/long-form.docx", text: "Word", label: "long-form Word document" },
                ]
          }
          preview="/resume-long.html"
        />
        <OutputRow
          name="short-form"
          title="Short-form resume"
          label="short-form resume"
          hidden={standalone || html === "unavailable"}
          sources={sources}
          downloads={
            downloads === "unavailable"
              ? []
              : [{ href: "/short-form.pdf", text: "PDF", label: "short-form PDF" }]
          }
          preview="/short-form.html"
        />
      </section>

      <section aria-labelledby="sources">
        <div className="section-heading">
          <h2 id="sources">Sources</h2>
        </div>
        <p id="sources-status" role="status">
          {sources.length ? "" : "Reading sources..."}
        </p>
        <div id="source-list">
          {sources.map((source) => (
            <SourceDetails key={source.id} source={source} outputNames={outputNames} />
          ))}
        </div>
      </section>
    </>
  );
}

function openLinkedSource(event: MouseEvent<HTMLAnchorElement>) {
  const target = document.querySelector(event.currentTarget.hash);
  if (target instanceof HTMLDetailsElement) target.open = true;
}

function OutputRow(props: {
  name: OutputName;
  title: string;
  label: string;
  hidden: boolean;
  sources: Source[];
  preview: string;
  downloads: { href: string; text: string; label: string }[];
}) {
  const used = props.sources.filter((source) => source.outputs.includes(props.name));
  return (
    <div className="output-row" id={props.name} hidden={props.hidden}>
      <div>
        <h3>{props.title}</h3>
        <p className="output-sources">
          {used.length > 0 && "Built from "}
          {used.map((source, index) => (
            <span key={source.id}>
              {index > 0 && ", "}
              <a href={`#source-${source.id}`} onClick={openLinkedSource}>
                {source.name}
              </a>
            </span>
          ))}
        </p>
      </div>
      <div className="output-links">
        <a
          className="wm-btn wm-btn-primary"
          href={props.preview}
          aria-label={`Preview ${props.label}`}
        >
          Preview HTML
        </a>
        {props.downloads.map((link) => (
          <a
            key={link.href}
            className="wm-btn wm-btn-secondary"
            href={link.href}
            download
            aria-label={`Download ${link.label}`}
          >
            {link.text}
          </a>
        ))}
      </div>
    </div>
  );
}

function MetaRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function SectionRow({ section }: { section: SourceSection }) {
  const references = section.references;
  return (
    <tr>
      <th scope="row">{section.name}</th>
      <td>
        {sectionContents(section)}
        {references && (
          <span
            className={
              references.resolved === references.total ? "reference-ok" : "reference-missing"
            }
          >
            {` · ${references.resolved} of ${references.total} matched`}
          </span>
        )}
      </td>
      <td>{section.fields.join(", ") || "-"}</td>
    </tr>
  );
}

function SourceDetails({
  source,
  outputNames,
}: {
  source: Source;
  outputNames: Record<OutputName, string>;
}) {
  const schema = schemaLabel(source.schema);
  return (
    <details className="source" id={`source-${source.id}`}>
      <summary>
        <span className="source-name">{source.name}</span>
        <span className="wm-badge" data-phase={source.error ? "failed" : undefined}>
          {source.error ? "Error" : schema}
        </span>
        <span className="source-used">
          Used by {source.outputs.map((output) => outputNames[output]).join(" and ")}
        </span>
      </summary>
      <div className="source-body">
        <p>{source.role}</p>
        {source.error && <p className="source-error">{source.error}</p>}
        <dl className="source-meta">
          <MetaRow label="Path">
            <code>{source.path}</code>
          </MetaRow>
          <MetaRow label="Schema">
            {source.schema?.url ? (
              <a href={source.schema.url} target="_blank" rel="noreferrer">
                {schema}
              </a>
            ) : (
              schema
            )}
            {source.schema?.validator && ` · validated by ${source.schema.validator}`}
          </MetaRow>
          {source.modified && (
            <MetaRow label="Modified">
              {new Date(source.modified).toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </MetaRow>
          )}
          {source.size !== undefined && <MetaRow label="Size">{formatSize(source.size)}</MetaRow>}
        </dl>
        {source.sections.length > 0 && (
          <div className="table-responsive">
            <table>
              <caption>
                {source.schema?.name === "Directory" ? "Folders" : "Top-level sections"}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Contents</th>
                  <th scope="col">Fields</th>
                </tr>
              </thead>
              <tbody>
                {source.sections.map((section) => (
                  <SectionRow key={section.name} section={section} />
                ))}
              </tbody>
            </table>
          </div>
        )}
        {source.notes.length > 0 && (
          <ul className="source-notes">
            {source.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
