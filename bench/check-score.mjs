// Fails if the replay differs from what is committed. Run after: npm run bench
// The score alone would miss a Keep that drops to Not proven, so the published page, which lists every verdict and citation, must match too.
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
const text = f => readFileSync(f, "utf8").replace(/\r\n/g, "\n"), bad = [];
const score = "evidence/run-1/score.json", page = "docs/index.html", replay = ".work/bench-replay";
if (!isDeepStrictEqual(JSON.parse(text(`${replay}/score.json`)), JSON.parse(text(score)))) bad.push(`Replayed score differs from ${score}`);
if (text(`${replay}/index.html`) !== text(page)) bad.push(`Replayed verdicts or citations differ from ${page}`);
if (bad.length) { console.error(bad.join("\n")); process.exit(1); }
console.log(`Replay matches ${score} and ${page}`);
