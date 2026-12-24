// Scores three methods against the answer key.
// usage: node bench/compare.mjs <verdicts.json> <workspace> [out.json]
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const [vf, ws, out] = process.argv.slice(2);
const key = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "answer-key.json"), "utf8")).endpoints;
const res = JSON.parse(readFileSync(vf, "utf8")), by = new Map(res.verdicts.map(v => [v.endpoint, v]));
const ids = Object.keys(key);
const missing = ids.filter(i => !by.has(i)), extra = [...by.keys()].filter(i => !key[i]);
if (missing.length || extra.length) throw new Error(`suspects do not match the key. missing: ${missing} extra: ${extra}`);

const files = [];
(function walk(rel) { for (const d of readdirSync(join(ws, rel), { withFileTypes: true })) { const p = rel ? `${rel}/${d.name}` : d.name;
  if (d.name === ".last-rites") continue; // history export is ours, a repo grep would not see it
  if (d.isDirectory()) walk(p); else if (!/\.(png|jpe?g|gif|ico|webp|woff2?|ttf|eot|zip|gz|mo)$/i.test(p)) files.push([p, readFileSync(join(ws, p), "utf8").split("\n")]); } })("");
/** Case-insensitive text search, ignoring the endpoint's own definition. */
const grep = (needle, v) => { const n = needle.toLowerCase(); for (const [p, ls] of files) for (let i = 0; i < ls.length; i++)
  if (ls[i].toLowerCase().includes(n) && !(p === v.file && i + 1 >= v.docStart && i + 1 <= v.end)) return `${p}:${i + 1}`; return null; };

const methods = {
  "Logs only": () => true,
  "Logs + text search (full path)": id => !grep(id.split(" ")[1], by.get(id)),
  "Logs + text search (last part of path)": id => !grep(id.split("/")[1], by.get(id)),
  "Last Rites": id => by.get(id).verdict === "retire",
};
const needed = ids.filter(i => key[i].needed), dead = ids.filter(i => !key[i].needed), table = {};
for (const [name, clears] of Object.entries(methods)) {
  const cleared = new Set(ids.filter(clears));
  table[name] = { wrongDeletions: needed.filter(i => cleared.has(i)), wronglyBlocked: dead.filter(i => !cleared.has(i)), correctlyCleared: dead.filter(i => cleared.has(i)).length };
}
console.log(`${ids.length} silent endpoints: ${needed.length} still needed, ${dead.length} dead\n`);
console.log("| Method | Wrong deletions | Dead but blocked | Dead and cleared |\n| --- | --- | --- | --- |");
for (const [n, t] of Object.entries(table)) console.log(`| ${n} | ${t.wrongDeletions.length} of ${needed.length} | ${t.wronglyBlocked.length} of ${dead.length} | ${t.correctlyCleared} of ${dead.length} |`);
for (const [n, t] of Object.entries(table).slice(1)) { console.log(`\n${n}`); for (const i of t.wrongDeletions) console.log(`  WRONG DELETION  ${i} (${key[i].why})`); for (const i of t.wronglyBlocked) console.log(`  blocked, dead   ${i} (${key[i].why})`); }
const s = res.stats; console.log(`\nLast Rites: ${s.agentRuns} agent runs, ${Math.round(s.ms / 1000)}s, $${s.costUsd.toFixed(2)} at list price, model ${s.model}`);
if (out) writeFileSync(out, JSON.stringify({ sha: res.sha, stats: s, needed: needed.length, dead: dead.length, table }, null, 2));
