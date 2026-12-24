// npm run bench       replay stored evidence: citations re-checked, verdicts recomputed, no AI
// npm run bench:live  new agent run (needs a signed-in Claude Code; costs about $2.50 at list price)
import { cpSync, existsSync, readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { loadConfig, runAll, recheck } from "../src/engine.js";
import { writePage } from "../src/page.js";
try {
  const live = process.argv.includes("--live"), config = loadConfig("demo/last-rites.json");
  if (!existsSync(config.repo)) throw new Error("demo shop missing; run: npm run setup:demo");
  const out = join(".work", live ? "bench-live" : "bench-replay");
  rmSync(out, { recursive: true, force: true });
  if (!live) cpSync("evidence/run-1", out, { recursive: true });
  const res = live ? await runAll(config, out, { say: m => console.log(m) }) : await recheck(config, out);
  execFileSync(process.execPath, ["bench/compare.mjs", join(out, "verdicts.json"), join(out, "workspace"), join(out, "score.json")], { stdio: "inherit" });
  writePage(res, out, { ...config.page, score: JSON.parse(readFileSync(join(out, "score.json"), "utf8")) });
  console.log(`\nEvidence page: ${join(out, "index.html")}`);
} catch (e) { console.error(`bench: ${e.message}`); process.exit(1); }
