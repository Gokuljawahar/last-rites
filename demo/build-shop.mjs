// Builds the demo shop repo: OSPOS 3.4.4 plus simulated legacy commits.
// usage: node demo/build-shop.mjs <ospos checkout> <new repo dir> <steps module>
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
const [src, out, stepsFile] = process.argv.slice(2).map(p => resolve(p));
if (existsSync(out)) { console.error(`${out} already exists; remove it first`); process.exit(1); }
const { steps } = await import(pathToFileURL(stepsFile));
mkdirSync(out, { recursive: true });
const tar = join(out, "..", "shop-src.tar");
execFileSync("git", ["-c", "core.autocrlf=false", "-C", src, "archive", "--format=tar", "-o", tar, "HEAD"]);
execFileSync("tar", ["-xf", "../shop-src.tar"], { cwd: out }); rmSync(tar);
const git = (args, date) => execFileSync("git", ["-c", "core.autocrlf=false", "-c", "core.safecrlf=false", ...args], { cwd: out, stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, ...(date && { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_AUTHOR_NAME: "Shop Dev", GIT_AUTHOR_EMAIL: "dev@example.invalid", GIT_COMMITTER_NAME: "Shop Dev", GIT_COMMITTER_EMAIL: "dev@example.invalid" }) } });
git(["init", "-q", "-b", "main"]); git(["config", "core.autocrlf", "false"]);
rmSync(join(out, ".github"), { recursive: true, force: true }); // upstream CI would run on the demo repo
git(["add", "-A", "-f"]); git(["commit", "-qm", "Import Open Source Point of Sale 3.4.4"], "2023-01-09T09:00:00Z");
for (const s of steps) {
  for (const [f, code] of s.methods ?? []) { // add methods at the end of a class
    const p = join(out, f), t = readFileSync(p, "utf8"), i = t.lastIndexOf("}");
    writeFileSync(p, `${t.slice(0, i).trimEnd()}\n\n${code.replace(/^\n+|\s+$/g, "")}\n}\n`);
  }
  for (const [f, from, to] of s.edits ?? []) {
    const p = join(out, f), t = readFileSync(p, "utf8");
    if (t.split(from).length !== 2) throw new Error(`${s.message}: text to edit must occur once in ${f}`);
    writeFileSync(p, t.replace(from, () => to));
  }
  for (const [f, text] of Object.entries(s.files ?? {})) { mkdirSync(dirname(join(out, f)), { recursive: true }); writeFileSync(join(out, f), text.replace(/^\n/, "")); }
  git(["add", "-A"]); git(["commit", "-qm", s.message], s.date);
}
console.log(git(["log", "--format=%h %ad %s", "--date=short"]).toString().trim());
