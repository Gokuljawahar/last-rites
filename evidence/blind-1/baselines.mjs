// Verdicts from every method for blind test 1. No answer key, no scoring.
// The file walk and grep below are copied unchanged from bench/compare.mjs.
// usage: node evidence/blind-1/baselines.mjs <verdicts.json> <workspace> <out.json>
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const [vf, ws, out] = process.argv.slice(2);
const res = JSON.parse(readFileSync(vf, "utf8"));

const files = [];
(function walk(rel) { for (const d of readdirSync(join(ws, rel), { withFileTypes: true })) { const p = rel ? `${rel}/${d.name}` : d.name;
  if (d.name === ".last-rites") continue; // history export is ours, a repo grep would not see it
  if (d.isDirectory()) walk(p); else if (!/\.(png|jpe?g|gif|ico|webp|woff2?|ttf|eot|zip|gz|mo)$/i.test(p)) files.push([p, readFileSync(join(ws, p), "utf8").split("\n")]); } })("");
/** Case-insensitive text search, ignoring the endpoint's own definition. */
const grep = (needle, v) => { const n = needle.toLowerCase(); for (const [p, ls] of files) for (let i = 0; i < ls.length; i++)
  if (ls[i].toLowerCase().includes(n) && !(p === v.file && i + 1 >= v.docStart && i + 1 <= v.end)) return `${p}:${i + 1}`; return null; };

const rows = res.verdicts.map(v => {
  const uri = v.endpoint.split(" ")[1], full = grep(uri, v), last = grep(v.endpoint.split("/")[1], v);
  return { endpoint: v.endpoint, logsOnly: "clear", fullPath: full ? "block" : "clear", fullPathHit: full, lastPart: last ? "block" : "clear", lastPartHit: last,
    lastRites: v.verdict, cited: v.proofs.map(p => `${p.file}:${p.line}`), reasons: v.reasons };
});
writeFileSync(out, JSON.stringify(rows, null, 2) + "\n");
console.log(JSON.stringify(rows, null, 1));
