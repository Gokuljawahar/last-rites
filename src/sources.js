// The places proof of life can hide, and the clean copy of the repo agents may read.
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { must, run } from "./proc.js";

export const HISTORY_FILE = ".last-rites/git-history.txt";
export const SEARCHES = {
  schedules: "Cron files, schedulers, queue workers, job definitions, and the scripts they start. Follow each job name through its wrapper script or lookup table to the URL it finally calls.",
  dynamic_routes: "Application code that builds a URL from variables, joined strings, arrays, config values or loops, in PHP, views or JavaScript. Work out which concrete endpoints each one can produce, using the actual values the variables take.",
  templates: "Links inside email, SMS, PDF or print templates, and in database content such as seeds and SQL files. Placeholders may stand for part of the path.",
  clients: "Mobile, partner or other client code kept with the repo, including old releases still in use. URLs may be assembled from constants.",
  docs: "Config files, runbooks and docs that tell a person or a system to use the endpoint, including procedures done by hand once a year.",
  git_history: `The exported git history in ${HISTORY_FILE}. Look for endpoints that were removed and then restored, and what the commit messages say about who needed them.`,
};
const BINARY = /\.(png|jpe?g|gif|ico|webp|svg|woff2?|ttf|eot|zip|gz|mo|map)$/i;

function walk(root, rel, out = []) {
  const full = join(root, rel);
  if (statSync(full).isFile()) { if (!BINARY.test(rel)) out.push({ file: rel.replaceAll("\\", "/"), bytes: statSync(full).size }); return out; }
  for (const n of readdirSync(full).sort()) walk(root, join(rel, n), out);
  return out;
}

/** Export HEAD (not the working tree) without .git, plus the git history as a citable text file. */
export async function makeWorkspace(repo, dir) {
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, ".last-rites"), { recursive: true });
  const sha = (await must("git", ["-C", repo, "rev-parse", "HEAD"])).trim();
  await must("git", ["-c", "core.autocrlf=false", "-C", repo, "archive", "--format=tar", "-o", join(dir, "..", "src.tar"), sha]);
  await must("tar", ["-xf", "../src.tar"], { cwd: dir });
  rmSync(join(dir, "..", "src.tar"));
  const shallow = (await must("git", ["-C", repo, "rev-parse", "--is-shallow-repository"])).trim() === "true";
  const h = await run("git", ["-C", repo, "log", "--no-color", "--no-ext-diff", "--min-parents=1", "--date=short", "-p", "-U0",
    "--format=%n=== commit %H%n=== date %ad%n=== message %B", sha, "--", ".", ":(exclude)*.lock", ":(exclude)*.min.*", ":(exclude)package-lock.json"], { timeoutMs: 60000 });
  const all = await run("git", ["-C", repo, "log", "--no-color", "--date=short", "--format=%H %ad %s", sha]);
  let history = { ok: false, reason: "git log failed" };
  if (shallow) history.reason = "repo is a shallow clone, so its history is incomplete";
  else if (h.code === 0 && all.code === 0) {
    const text = `All commits, newest first:\n${all.stdout}\nChanges since the first commit, newest first:\n${h.stdout}`;
    if (text.length > 4e6) history.reason = "git history is too large to search in full";
    else { writeFileSync(join(dir, HISTORY_FILE), text); history = { ok: true }; }
  }
  return { sha, history };
}

/** Resolve each required search to real files, or say why it cannot run. */
export function resolveSources(ws, config, history) {
  const res = {};
  for (const name of Object.keys(SEARCHES)) {
    if (name === "git_history") { res[name] = history.ok ? { ok: true, paths: [HISTORY_FILE], files: walk(ws, HISTORY_FILE) } : { ok: false, reason: history.reason }; continue; }
    const c = config.sources?.[name];
    if (c?.absent && c?.by) { res[name] = { ok: true, attested: `${c.by} states: ${c.absent}`, paths: [], files: [] }; continue; }
    if (!c?.paths?.length) { res[name] = { ok: false, reason: "no source configured" }; continue; }
    const gone = c.paths.filter(p => !existsSync(join(ws, p)));
    if (gone.length) { res[name] = { ok: false, reason: `source missing: ${gone.join(", ")}` }; continue; }
    const files = c.paths.flatMap(p => walk(ws, p));
    res[name] = files.length ? { ok: true, paths: c.paths, files } : { ok: false, reason: "source is empty" };
  }
  return res;
}
