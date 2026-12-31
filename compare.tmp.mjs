// Compares prerendered pages and fragments with the original HTML.
import { Window } from "happy-dom";
import { readFileSync } from "node:fs";

const [origDir, newDir] = process.argv.slice(2);
const read = (f) => readFileSync(f, "utf8");
const assemble = (file) =>
  read(`${origDir}/${file}`).replace(/<!-- include ([a-z-]+) -->/g, (_, n) => read(`${origDir}/${n}.html`));

function canon(html, fragment) {
  const window = new Window();
  const doc = window.document;
  let root;
  if (fragment) {
    const t = doc.createElement("template");
    t.innerHTML = html;
    root = t.content;
  } else {
    doc.write(html);
    root = doc.documentElement;
  }
  const lines = [];
  const segments = [""];
  const blocks = new Set(["a", "abbr", "b", "br", "code", "em", "i", "img", "kbd", "small", "span", "strong"]);
  const walk = (node, depth) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 8) continue;
      if (child.nodeType === 3) {
        const text = child.textContent.replace(/\s+/g, " ");
        segments[segments.length - 1] += text;
        if (text.trim()) lines.push(`${"  ".repeat(depth)}#${text.trim()}`);
        continue;
      }
      const attrs = [...child.attributes].map((a) => `${a.name}=${a.value}`).toSorted().join(" ");
      lines.push(`${"  ".repeat(depth)}<${child.localName} ${attrs}>`);
      const inline = blocks.has(child.localName);
      if (!inline) segments.push("");
      walk(child, depth + 1);
      if (!inline) segments.push("");
    }
  };
  walk(fragment ? root : root, 0);
  const text = segments.map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
  window.happyDOM.close();
  return { lines, text };
}

let ok = true;
for (const [orig, next, fragment] of [
  ["home.html", "home.html", false],
  ["docs.html", "docs.html", false],
  ["footer.html", "footer.html", true],
  ["features.html", "features.html", true],
  ["docs-content.html", "docs-content.html", true],
]) {
  const a = canon(fragment ? read(`${origDir}/${orig}`) : assemble(orig), fragment);
  const b = canon(read(`${newDir}/${next}`), fragment);
  const structure = a.lines.join("\n") === b.lines.join("\n");
  const text = a.text === b.text;
  console.log(`${orig}: structure ${structure ? "same" : "DIFFERENT"}, text ${text ? "same" : "DIFFERENT"}`);
  if (!structure) {
    for (let i = 0; i < Math.max(a.lines.length, b.lines.length); i++)
      if (a.lines[i] !== b.lines[i]) {
        console.log(`  first diff at ${i}:\n  - ${a.lines[i]}\n  + ${b.lines[i]}`);
        break;
      }
  }
  if (!text) {
    const x = a.text.split("\n"), y = b.text.split("\n");
    const i = x.findIndex((line, n) => line !== y[n]);
    console.log(`  text diff at segment ${i}:\n  - ${x[i]}\n  + ${y[i]}`);
  }
  ok &&= structure && text;
}
process.exit(ok ? 0 : 1);
