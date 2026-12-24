// Opens the removal pull request for a Retire verdict. Never merges.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { must, run } from "./proc.js";
import { discoverRoutes } from "./routes.js";
import { recheck } from "./engine.js";

export function removeMethod(src, { docStart, end }) {
  const lines = src.split("\n");
  let from = docStart - 1, to = end;
  if (lines[to]?.trim() === "") to++; else if (lines[from - 1]?.trim() === "") from--;
  return [...lines.slice(0, from), ...lines.slice(to)].join("\n");
}

/** php -l, locally or in the configured image. If neither works, the pull request says it was not checked. */
async function syntaxCheck(file, image) {
  let r = await run("php", ["-l", file]);
  if (r.code < 0 && image) r = await run("docker", ["run", "--rm", "-i", "--entrypoint", "php", image, "-l"], { input: readFileSync(file, "utf8") });
  if (/No syntax errors/.test(r.stdout)) return { note: "PHP syntax check passed" };
  if (/(Parse|Fatal|syntax) error/i.test(r.stdout + r.stderr)) return { bad: (r.stdout + r.stderr).trim().slice(0, 300) };
  return { note: "PHP syntax was **not checked** (PHP not available)" };
}

export function prBody(v, res, approver, syntaxNote) {
  return `**Verdict: Retire.** ${v.reasons.join("; ")}.

- Removes \`${v.method}\` from \`${v.file}\` (${v.endpoint})
- ${res.window.days} days of access log, 0 hits
- ${syntaxNote}
- Evidence gathered at commit \`${res.sha}\`, Irys board \`${v.board}\`

| Searched | What was looked at |
| --- | --- |
${v.notes.map(n => `| ${n.search} | ${n.note.replace(/\s+/g, " ").replaceAll("|", "\\|")} |`).join("\n")}

**Waiting for approval by ${approver}.** Last Rites never merges.
`;
}

export async function openPr(config, outDir, id, { dryRun = false } = {}) {
  const res = await recheck(config, outDir);
  const v = res.verdicts.find(x => x.endpoint === id);
  if (!v) throw new Error(`${id} is not a suspect in this run`);
  if (v.verdict !== "retire") throw new Error(`Refused: ${id} is "${v.verdict}". ${v.reasons.join("; ")}`);
  const branch = `last-rites/retire-${id.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const wt = mkdtempSync(join(tmpdir(), "last-rites-pr-"));
  await must("git", ["-C", config.repo, "worktree", "add", "-q", "-B", branch, wt, res.sha]);
  try {
    const before = discoverRoutes(wt).endpoints.map(e => e.id);
    const f = join(wt, v.file);
    writeFileSync(f, removeMethod(readFileSync(f, "utf8"), v));
    const after = new Set(discoverRoutes(wt).endpoints.map(e => e.id));
    const gone = before.filter(x => !after.has(x));
    if (gone.length !== 1 || gone[0] !== id) throw new Error(`Refused: the edit would remove ${gone.join(", ") || "nothing"}`);
    const lint = await syntaxCheck(f, config.phpImage);
    if (lint.bad) throw new Error(`Refused: PHP syntax error after removal: ${lint.bad}`);
    const diff = await must("git", ["-C", wt, "diff"]);
    if (dryRun) return { diff, branch, body: prBody(v, res, config.approver, lint.note) };
    await must("git", ["-C", wt, "commit", "-qam", `Retire ${id}\n\nNo proof of life found by Last Rites. Needs approval by ${config.approver}.`]);
    await must("git", ["-C", wt, "push", "-q", "-u", "origin", branch]);
    const url = (await must("gh", ["pr", "create", "--head", branch, "--title", `Retire ${id}`, "--body", prBody(v, res, config.approver, lint.note)], { cwd: wt })).trim();
    return { url, branch, diff };
  } finally { await run("git", ["-C", config.repo, "worktree", "remove", "--force", wt]); rmSync(wt, { recursive: true, force: true }); }
}
