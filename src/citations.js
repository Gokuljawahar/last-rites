// A finding only counts if code can find the quoted text on the cited line.
import { readFileSync, statSync, realpathSync } from "node:fs";
import { resolve, relative, isAbsolute, sep } from "node:path";

const norm = s => s.replace(/\s+/g, " ").trim();

export function confirmCitation(root, { file, line, quote }, endpoint) {
  const no = reason => ({ ok: false, reason });
  if (typeof file !== "string" || !file) return no("no file given");
  if (!Number.isInteger(line) || line < 1) return no("no valid line number");
  if (typeof quote !== "string" || norm(quote).length < 6) return no("quote missing or too short");
  if (isAbsolute(file)) return no("path must be relative to the repo");
  let full;
  try { full = realpathSync(resolve(root, file)); if (!statSync(full).isFile()) return no("not a file"); }
  catch { return no("file does not exist"); }
  const rel = relative(realpathSync(root), full);
  if (rel.startsWith("..") || isAbsolute(rel)) return no("path leaves the repo");
  const lines = readFileSync(full, "utf8").split(/\r?\n/);
  if (line > lines.length) return no(`file has only ${lines.length} lines`);
  const text = norm(lines[line - 1]);
  if (!text.includes(norm(quote))) return no("quoted text is not on that line");
  const path = rel.split(sep).join("/");
  if (endpoint && path === endpoint.file && line >= endpoint.docStart && line <= endpoint.end)
    return no("cites the endpoint's own definition");
  return { ok: true, file: path, line, text: lines[line - 1].trim() };
}

/** If the quote is right but the line is off, and the quote occurs exactly once, use the real line. */
export function locate(root, c, endpoint) {
  const first = confirmCitation(root, c, endpoint);
  if (first.ok || first.reason !== "quoted text is not on that line" && !first.reason.startsWith("file has only")) return first;
  const hits = readFileSync(resolve(root, c.file), "utf8").split(/\r?\n/).flatMap((l, i) => norm(l).includes(norm(c.quote)) ? [i + 1] : []);
  return hits.length === 1 ? confirmCitation(root, { ...c, line: hits[0] }, endpoint) : first;
}
