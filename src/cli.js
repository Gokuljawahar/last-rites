#!/usr/bin/env node
import { resolve } from "node:path";
import { loadConfig, runAll, recheck } from "./engine.js";
import { openPr } from "./pr.js";

const USAGE = `last-rites <command> [--config last-rites.json] [--out .last-rites-run]
  run              search for proof of life and print one verdict per silent endpoint
  recheck          recompute verdicts from stored evidence (no AI, no cost)
  pr "<endpoint>"  open the removal pull request for a Retire verdict (--dry-run to preview)`;
const argv = process.argv.slice(2), pos = [], opt = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--dry-run") opt.dryRun = true;
  else if (argv[i].startsWith("--")) opt[argv[i].slice(2)] = argv[++i];
  else pos.push(argv[i]);
}
const LABEL = { retire: "RETIRE    ", keep: "KEEP      ", "not-proven": "NOT PROVEN" };
function print(res) {
  for (const v of res.verdicts) {
    console.log(`\n${LABEL[v.verdict]} ${v.endpoint}`);
    if (v.verdict === "keep") for (const p of v.proofs) console.log(`    ${p.file}:${p.line}  ${p.text}\n      ${p.explanation}`);
    else for (const r of v.reasons) console.log(`    ${r}`);
  }
  const n = k => res.verdicts.filter(v => v.verdict === k).length;
  console.log(`\n${n("retire")} retire, ${n("keep")} keep, ${n("not-proven")} not proven. ${res.stats.agentRuns} agent runs, ${Math.round(res.stats.ms / 1000)}s, $${res.stats.costUsd.toFixed(2)} at list price.`);
}
try {
  const [cmd, id] = pos;
  if (!["run", "recheck", "pr"].includes(cmd) || (cmd === "pr" && !id)) { console.log(USAGE); process.exit(cmd ? 2 : 0); }
  const config = loadConfig(opt.config ?? "last-rites.json"), out = resolve(opt.out ?? ".last-rites-run");
  if (cmd === "run") print(await runAll(config, out, { say: m => console.log(m) }));
  else if (cmd === "recheck") print(await recheck(config, out));
  else { const r = await openPr(config, out, id, opt); console.log(r.url ?? `${r.diff}\n${r.body}`); }
} catch (e) { console.error(`last-rites: ${e.message}`); process.exit(1); }
