function splitLines(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
}

// Myers O(ND) shortest edit script over lines. Returns null when more than maxEdits edits are needed.
function myers(a, b, maxEdits) {
  const n = a.length;
  const m = b.length;
  const limit = Math.min(maxEdits, n + m);
  const offset = limit + 1;
  const v = new Int32Array(2 * limit + 3);
  const trace = [];
  for (let d = 0; d <= limit; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x =
        k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])
          ? v[offset + k + 1]
          : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) return backtrack(trace, offset, a, b);
    }
  }
  return null;
}

function backtrack(trace, offset, a, b) {
  const edits = [];
  let x = a.length;
  let y = b.length;
  for (let d = trace.length - 1; d >= 0; d--) {
    const v = trace[d];
    const k = x - y;
    const previousK =
      k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? k + 1 : k - 1;
    const previousX = v[offset + previousK];
    const previousY = previousX - previousK;
    while (x > previousX && y > previousY) {
      edits.push({ type: "context", text: a[x - 1] });
      x--;
      y--;
    }
    if (d > 0) {
      if (x === previousX) edits.push({ type: "add", text: b[previousY] });
      else edits.push({ type: "del", text: a[previousX] });
    }
    x = previousX;
    y = previousY;
  }
  return edits.reverse();
}

// Every line of both files as a context, add or del entry, in order.
export function lineEdits(beforeText, afterText, { maxEdits = 2000 } = {}) {
  const a = splitLines(beforeText);
  const b = splitLines(afterText);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (
    end < a.length - start &&
    end < b.length - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end++;
  const middleA = a.slice(start, a.length - end);
  const middleB = b.slice(start, b.length - end);
  const middle = myers(middleA, middleB, maxEdits) ?? [
    ...middleA.map((text) => ({ type: "del", text })),
    ...middleB.map((text) => ({ type: "add", text })),
  ];
  return [
    ...a.slice(0, start).map((text) => ({ type: "context", text })),
    ...middle,
    ...a.slice(a.length - end).map((text) => ({ type: "context", text })),
  ];
}

/**
 * @param {string} beforeText
 * @param {string} afterText
 * @param {{ context?: number, maxEdits?: number }} [options]
 */
export function diffLines(beforeText, afterText, { context = 3, maxEdits } = {}) {
  let oldNumber = 0;
  let newNumber = 0;
  const lines = lineEdits(beforeText, afterText, { maxEdits }).map((edit) => {
    if (edit.type !== "add") oldNumber++;
    if (edit.type !== "del") newNumber++;
    return {
      type: edit.type,
      text: edit.text,
      ...(edit.type !== "add" && { oldNumber }),
      ...(edit.type !== "del" && { newNumber }),
    };
  });

  const ranges = [];
  lines.forEach((line, index) => {
    if (line.type === "context") return;
    const from = Math.max(0, index - context);
    const to = Math.min(lines.length, index + context + 1);
    const last = ranges.at(-1);
    if (last && from <= last[1]) last[1] = to;
    else ranges.push([from, to]);
  });

  const hunks = ranges.map(([from, to]) => {
    const slice = lines.slice(from, to);
    const olds = slice.filter((line) => line.type !== "add");
    const news = slice.filter((line) => line.type !== "del");
    return {
      from,
      to,
      oldStart: olds[0]?.oldNumber ?? 0,
      oldLines: olds.length,
      newStart: news[0]?.newNumber ?? 0,
      newLines: news.length,
    };
  });
  return {
    added: lines.filter((line) => line.type === "add").length,
    removed: lines.filter((line) => line.type === "del").length,
    lines,
    hunks,
  };
}
