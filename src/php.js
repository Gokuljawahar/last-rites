// Just enough PHP lexing to find methods and their exact line ranges.
// Blanks out strings and comments (same length) so braces inside them are ignored.
export function maskPhp(src) {
  const out = src.split("");
  const blank = (a, b) => { for (let i = a; i < b && i < out.length; i++) if (out[i] !== "\n") out[i] = " "; };
  let i = 0;
  while (i < src.length) {
    const two = src.slice(i, i + 2);
    let end;
    if (two === "/*") { end = src.indexOf("*/", i + 2); end = end < 0 ? src.length : end + 2; }
    else if (two === "//" || (src[i] === "#" && src[i + 1] !== "[")) {
      end = src.indexOf("\n", i); if (end < 0) end = src.length;
      const close = src.indexOf("?>", i); if (close >= 0 && close < end) end = close;
    } else if (src[i] === "'" || src[i] === '"' || src[i] === "`") {
      const q = src[i]; end = i + 1;
      while (end < src.length && src[end] !== q) end += src[end] === "\\" ? 2 : 1;
      end++;
    } else if (src.startsWith("<<<", i)) {
      const m = /^<<<[ \t]*(['"]?)(\w+)\1\r?\n/.exec(src.slice(i, i + 200));
      if (!m) { i += 3; continue; }
      const close = new RegExp(`\\n[ \\t]*${m[2]}\\b`, "g"); close.lastIndex = i + m[0].length - 1;
      const c = close.exec(src); end = c ? c.index + c[0].length : src.length;
    } else { i++; continue; }
    blank(i, end); i = end;
  }
  return out.join("");
}

const lineAt = (src, idx) => src.slice(0, idx).split("\n").length;

/** Public methods with 1-based inclusive line ranges; docStart includes the docblock and attributes. */
export function publicMethods(src) {
  const masked = maskPhp(src);
  const lines = src.split("\n");
  const maskedLines = masked.split("\n");
  const res = [];
  const re = /\bpublic\s+(?:static\s+)?function\s+&?(\w+)\s*\(/g;
  for (let m; (m = re.exec(masked)); ) {
    const open = masked.indexOf("{", m.index);
    if (open < 0) continue;
    let depth = 0, k = open;
    for (; k < masked.length; k++) {
      if (masked[k] === "{") depth++;
      else if (masked[k] === "}" && --depth === 0) break;
    }
    if (depth !== 0) throw new Error(`Unbalanced braces after ${m[1]}`);
    const start = lineAt(src, m.index), end = lineAt(src, k);
    let docStart = start;
    while (docStart > 1 && lines[docStart - 2].trim() !== "" &&
      (maskedLines[docStart - 2].trim() === "" || /^\s*#\[/.test(lines[docStart - 2]))) docStart--;
    res.push({ name: m[1], start, end, docStart });
  }
  return res;
}
