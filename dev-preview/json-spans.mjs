// Pure helpers shared by the server's format-preserving serializer and the editor in the browser.

export function parseWithSpans(text) {
  let i = 0;
  const skip = () => {
    while (i < text.length && " \t\n\r".includes(text[i])) i++;
  };
  const readString = () => {
    const start = i++;
    while (text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
    i++;
    return JSON.parse(text.slice(start, i));
  };
  const finish = (node) => {
    node.end = i;
    node.raw = text.slice(node.start, node.end);
    node.json = JSON.stringify(JSON.parse(node.raw));
    const lineStart = text.lastIndexOf("\n", node.keyStart - 1) + 1;
    node.lineIndent = text.slice(lineStart).match(/^[ \t]*/)[0];
    return node;
  };
  const value = (keyStart) => {
    skip();
    const node = { start: i, keyStart: keyStart ?? i };
    if (text[i] === "{" || text[i] === "[") {
      const isObject = text[i] === "{";
      const close = isObject ? "}" : "]";
      node.type = isObject ? "object" : "array";
      node.children = isObject ? new Map() : [];
      i++;
      skip();
      while (text[i] !== close) {
        if (isObject) {
          const childKeyStart = i;
          const key = readString();
          skip();
          i++;
          node.children.set(key, value(childKeyStart));
        } else {
          skip();
          node.children.push(value());
        }
        skip();
        if (text[i] === ",") {
          i++;
          skip();
        }
      }
      i++;
      return finish(node);
    }
    node.type = "primitive";
    if (text[i] === '"') readString();
    else
      i += text.slice(i).match(/^(?:-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/)[0].length;
    return finish(node);
  };
  return value();
}

// Maps a path of keys and array indexes to the 1-based lines that value occupies in the text.
export function indexJson(text) {
  const tree = parseWithSpans(text);
  const lineStarts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") lineStarts.push(i + 1);
  const lineOf = (offset) => {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (lineStarts[middle] <= offset) low = middle;
      else high = middle - 1;
    }
    return low + 1;
  };
  return {
    find(path) {
      let node = tree;
      for (const step of path) {
        if (node?.type === "object") node = node.children.get(String(step));
        else if (node?.type === "array") node = node.children[step];
        else return null;
      }
      if (!node) return null;
      return { startLine: lineOf(node.keyStart), endLine: lineOf(node.end - 1) };
    },
  };
}
