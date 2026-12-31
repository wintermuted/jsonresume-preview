import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { indexJson } from "../../dev-preview/json-spans.mjs";
import {
  describeRange,
  formatPath,
  pairedSpans,
  prunedCopy,
  type DiffLine,
  type DiffResult,
  type Path,
  type Span,
} from "./model.ts";
import { reducedMotion, useStore } from "./shared.tsx";
import { useSignal } from "./store.ts";

export type JsonView = "full" | "changes";
type Shown = { result: DiffResult } | { message: string; tone?: "error" };

function jsonIndexFor(lines: DiffLine[]) {
  try {
    return indexJson(
      `${lines
        .filter((line) => line.type !== "del")
        .map((line) => line.text)
        .join("\n")}\n`,
    );
  } catch {
    return null;
  }
}

function CodeCell({ line, span }: { line: DiffLine; span?: Span }) {
  if (!span || line.text.length === span.start + span.end)
    return <td className="diff-code">{line.text}</td>;
  return (
    <td className="diff-code">
      {line.text.slice(0, span.start)}
      <mark>{line.text.slice(span.start, line.text.length - span.end)}</mark>
      {line.text.slice(line.text.length - span.end)}
    </td>
  );
}

const signs = { context: " ", add: "+", del: "-" };

export function JsonPane({
  open,
  view,
  onView,
}: {
  open: boolean;
  view: JsonView;
  onView: (view: JsonView) => void;
}) {
  const store = useStore();
  const dataVersion = useSignal(store.data);
  useSignal(store.marks);
  const [fetched, setShown] = useState<Shown>({ message: "Loading JSON..." });
  const stale = useRef(false);
  const body = useRef<HTMLDivElement>(null);
  const focusLabel = useRef<HTMLParagraphElement>(null);
  const rows = useRef<(HTMLTableRowElement | null)[]>([]);
  const active = store.active;
  const file = store.files[active];
  const doc = store.activeDoc;

  // Fetches what Save would write, compared with the file on disk, shortly after edits stop.
  const scheduled = useRef({ open: false, active });
  useEffect(() => {
    const immediate = !scheduled.current.open || scheduled.current.active !== active;
    scheduled.current = { open, active };
    if (!open || !doc || doc.error || !doc.data) return;
    const data = doc.data;
    stale.current = true;
    let current = true;
    const timer = setTimeout(
      async () => {
        try {
          const response = await fetch(`/__resume-preview/api/documents/${active}/diff`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ data: prunedCopy(data) }),
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error);
          if (current) setShown({ result });
        } catch (error) {
          if (current)
            setShown({
              message: `Could not preview the JSON: ${(error as Error).message}`,
              tone: "error",
            });
        } finally {
          if (current) stale.current = false;
        }
      },
      immediate ? 0 : 200,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [open, active, doc, dataVersion]);

  const shown: Shown =
    !doc || doc.error || !doc.data
      ? { message: doc?.error ? `${file} could not be loaded.` : "Loading JSON..." }
      : fetched;
  const result = "result" in shown ? shown.result : undefined;
  const index = useMemo(() => (result ? jsonIndexFor(result.lines) : null), [result]);
  const indexByNew = useMemo(() => {
    const map: number[] = [];
    result?.lines.forEach((line, at) => {
      if (line.newNumber) map[line.newNumber] = at;
    });
    return map;
  }, [result]);
  const spans = useMemo(() => (result ? pairedSpans(result.lines) : new Map()), [result]);
  const full = view === "full";
  const groups = result ? (full ? [{ from: 0, to: result.lines.length }] : result.hunks) : [];
  const visible = new Set<number>();
  for (const group of groups) for (let at = group.from; at < group.to; at++) visible.add(at);

  // The rows of the shown JSON that belong to a path; `range` is missing when the path is not in
  // the JSON yet.
  const rangeRows = (path: Path | undefined) => {
    if (!path || !open || !result) return { rows: [] as number[], active: false };
    const range = index ? index.find(path) : null;
    const lines: number[] = [];
    if (range) {
      for (let at = indexByNew[range.startLine]; at <= indexByNew[range.endLine]; at++)
        if (visible.has(at)) lines.push(at);
    }
    return { rows: lines, range, active: true };
  };
  const follow = rangeRows(store.follow?.path);
  const hover = rangeRows(store.hover?.path);
  const focused = new Set(follow.rows);
  const hovered = new Set(hover.rows);

  const label = (mark: typeof follow, path: Path, verb: string, onScreen: boolean) => {
    const name = formatPath(path);
    if (mark.active && !mark.range) return `${verb} ${name}: not in the JSON yet`;
    if (!mark.active || !mark.range) return `${verb} ${name}`;
    return mark.rows.length
      ? `${verb} ${name}, ${describeRange(mark.range)}${onScreen ? "" : " (out of view)"}`
      : `${name}, ${describeRange(mark.range)}: unchanged, so hidden by Changes only`;
  };

  // Shows what the focus and pointer are on, preferring the pointer when it's somewhere else.
  useLayoutEffect(() => {
    const box = body.current?.getBoundingClientRect();
    const hoverOnScreen =
      !box ||
      hover.rows.some((at) => {
        const rect = rows.current[at]?.getBoundingClientRect();
        return rect && rect.bottom > box.top && rect.top < box.bottom;
      });
    const followPath = store.follow?.path;
    const hoverPath = store.hover?.path;
    const followLabel = followPath ? label(follow, followPath, "Following", true) : "";
    const hoverLabel = hoverPath ? label(hover, hoverPath, "Hovering", hoverOnScreen) : "";
    const same = hoverPath && followPath && formatPath(hoverPath) === formatPath(followPath);
    if (focusLabel.current) focusLabel.current.textContent = (!same && hoverLabel) || followLabel;
  });

  // Scrolls to the lines in focus when the focus moves, and once more if the table changes soon
  // after, which can cancel a smooth scroll in flight.
  useLayoutEffect(() => {
    const mark = store.follow;
    const container = body.current;
    if (!mark || !container || stale.current || !follow.rows.length) return;
    const settling = (mark.settleUntil ?? 0) > performance.now();
    if (!mark.scroll && !settling) return;
    store.followScrolled();
    const first = rows.current[follow.rows[0]];
    const last = rows.current[follow.rows.at(-1)!];
    if (!first || !last) return;
    const box = container.getBoundingClientRect();
    const top = first.getBoundingClientRect().top;
    const bottom = last.getBoundingClientRect().bottom;
    if (top >= box.top && bottom <= box.bottom) {
      // The target is already on screen: stop any smooth scroll still heading somewhere else.
      container.scrollTo({ top: container.scrollTop, behavior: "auto" });
      return;
    }
    const height = bottom - top;
    const margin =
      height > container.clientHeight - 48 ? 24 : (container.clientHeight - height) / 2;
    container.scrollTo({
      top: container.scrollTop + (top - box.top) - margin,
      behavior: reducedMotion() ? "auto" : "smooth",
    });
    store.followScrolled(performance.now() + 900);
    // Runs for a new focus or a new table, not for every hover.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [store.follow, result, view]);

  let content;
  let tone: string | undefined;
  if ("message" in shown) {
    content = (
      <p className="changes-empty" role={shown.tone === "error" ? "alert" : undefined}>
        {shown.message}
      </p>
    );
    tone = shown.tone;
  } else if (!full && !shown.result.hunks.length) {
    content = (
      <p className="changes-empty">
        {doc?.dirty ? `No differences from ${file} on disk.` : `No unsaved changes in ${file}.`}
      </p>
    );
  } else {
    const { lines } = shown.result;
    content = (
      <table className="diff">
        <caption className="visually-hidden">
          {full ? "JSON" : "Changes"} for {shown.result.path}
        </caption>
        {groups.map((group) => (
          <tbody key={group.from}>
            {!full && "oldStart" in group && (
              <tr className="diff-hunk">
                <th colSpan={4} scope="colgroup">
                  {`@@ -${group.oldStart},${group.oldLines} +${group.newStart},${group.newLines} @@`}
                </th>
              </tr>
            )}
            {lines.slice(group.from, group.to).map((line, offset) => {
              const at = group.from + offset;
              const marks = `${focused.has(at) ? " diff-focus" : ""}${hovered.has(at) ? " diff-hover" : ""}`;
              return (
                <tr
                  key={at}
                  ref={(row) => {
                    rows.current[at] = row;
                  }}
                  className={`diff-${line.type}${marks}`}
                >
                  <td className="diff-num">{line.oldNumber ?? ""}</td>
                  <td className="diff-num">{line.newNumber ?? ""}</td>
                  <td className="diff-sign">{signs[line.type]}</td>
                  <CodeCell line={line} span={spans.get(line)} />
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    );
  }

  return (
    <aside
      id="changes-pane"
      className="changes-pane"
      aria-labelledby="changes-heading"
      hidden={!open}
    >
      <div className="changes-head">
        <h2 id="changes-heading">JSON</h2>
        <div className="view-switch" role="group" aria-label="What to show">
          <button type="button" aria-pressed={full} onClick={() => onView("full")}>
            Full file
          </button>
          <button type="button" aria-pressed={!full} onClick={() => onView("changes")}>
            Changes only
          </button>
        </div>
        <p id="changes-stat" className="changes-stat">
          {result &&
            (result.added || result.removed ? (
              <>
                <span className="stat-add">+{result.added}</span>{" "}
                <span className="stat-del">-{result.removed}</span> lines
              </>
            ) : (
              "No changes"
            ))}
        </p>
      </div>
      <p className="changes-hint">
        What Save will write to <span id="changes-file">{file}</span>. Lines that differ from the
        file on disk are marked.
      </p>
      <p id="changes-focus" className="changes-focus" ref={focusLabel}></p>
      <div
        id="changes-body"
        className="changes-body"
        tabIndex={0}
        role="region"
        aria-label="JSON preview"
        data-tone={tone ?? ""}
        ref={body}
      >
        {content}
      </div>
    </aside>
  );
}
