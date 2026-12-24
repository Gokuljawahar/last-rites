// Scores blind test 1. Verdicts come from commit 81d427a, the key from Gemini's own text.
// usage: node evidence/blind-1/score.mjs   (from the repo root)
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
const rows = JSON.parse(execFileSync("git", ["show", "81d427a:evidence/blind-1/results.json"], { encoding: "utf8" }));
const text = readFileSync("evidence/blind-1/answer-key-gemini.txt", "utf8");
const key = {};
for (const m of text.matchAll(/\d\w+::\w+\(\)(GET|POST) \/([a-z_\/]+)(NEEDED|DEAD)/g)) key[`${m[1]} ${m[2].includes("/") ? m[2] : m[2] + "/index"}`] = m[3];
if (Object.keys(key).length !== 8 || rows.length !== 8 || rows.some(r => !key[r.endpoint])) throw new Error("key and results do not match");
const needed = rows.filter(r => key[r.endpoint] === "NEEDED"), dead = rows.filter(r => key[r.endpoint] === "DEAD");
const methods = { "Logs only": r => r.logsOnly === "clear", "Logs + text search (full path)": r => r.fullPath === "clear",
  "Logs + text search (last part of path)": r => r.lastPart === "clear", "Last Rites": r => r.lastRites === "retire" };
const table = Object.fromEntries(Object.entries(methods).map(([n, clears]) => [n, {
  wrongDeletions: needed.filter(clears).map(r => r.endpoint), wronglyBlocked: dead.filter(r => !clears(r)).map(r => r.endpoint) }]));
const notProven = rows.filter(r => r.lastRites === "not-proven").map(r => ({ endpoint: r.endpoint, key: key[r.endpoint] }));
writeFileSync("evidence/blind-1/score.json", JSON.stringify({ needed: needed.length, dead: dead.length, table, notProven, kept: needed.filter(r => r.lastRites === "keep").length }, null, 2) + "\n");
console.log("| Method | Wrong deletions | Dead but blocked |\n| --- | --- | --- |");
for (const [n, t] of Object.entries(table)) console.log(`| ${n} | ${t.wrongDeletions.length} of ${needed.length} | ${t.wronglyBlocked.length} of ${dead.length} |`);
console.log(JSON.stringify(table, null, 1), "\nnot proven:", notProven);
for (const r of rows) if ((key[r.endpoint] === "NEEDED") !== (r.lastRites === "keep") && !(key[r.endpoint] === "DEAD" && r.lastRites === "retire")) console.log("DISAGREE", r.endpoint, key[r.endpoint], r.lastRites);
