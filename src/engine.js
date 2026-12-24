import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { discoverRoutes } from "./routes.js";
import { readLog } from "./logs.js";
import { makeWorkspace, resolveSources, SEARCHES } from "./sources.js";
import { hunt } from "./hunter.js";
import { openBlackboard } from "./blackboard.js";
import { writePage } from "./page.js";
import { storeEvidence, evaluate } from "./evidence.js";

export function loadConfig(file) {
  const c = JSON.parse(readFileSync(file, "utf8")), base = dirname(resolve(file));
  for (const k of ["start", "end", "file", "minDays"]) if (!c.log?.[k]) throw new Error(`config: log.${k} is required`);
  if (!c.approver) throw new Error("config: approver (a named person) is required");
  return { ...c, repo: resolve(base, c.repo), log: { ...c.log, file: resolve(base, c.log.file) } };
}

export async function prepare(config, outDir) {
  outDir = resolve(outDir); // git -C and the Irys server run from other folders
  mkdirSync(outDir, { recursive: true });
  const ws = join(outDir, "workspace");
  const { sha, history } = await makeWorkspace(config.repo, ws);
  const routes = discoverRoutes(ws);
  const log = await readLog(config.log.file, config.log, routes);
  const suspects = routes.endpoints.filter(e => log.hits.get(e.id) === 0);
  const logFor = e => ({ days: log.days, minDays: config.log.minDays, hits: log.hits.get(e.id), longestGapDays: log.longestGapDays, unparsed: log.unparsed, outside: log.outside });
  return { ws, sha, routes, log, logFor, suspects, sources: resolveSources(ws, config, history) };
}

async function pool(jobs, n) {
  const q = [...jobs.entries()], out = [];
  await Promise.all(Array.from({ length: n }, async () => { for (let j; (j = q.shift()); ) out[j[0]] = await j[1](); }));
  return out;
}

export async function runAll(config, outDir, { say = () => {} } = {}) {
  outDir = resolve(outDir);
  const t0 = Date.now(), p = await prepare(config, outDir);
  say(`${p.routes.endpoints.length} endpoints, ${p.log.lines} log lines over ${p.log.days} days, ${p.suspects.length} with no traffic`);
  const { model = "sonnet", timeoutSec = 420, parallel = 4, batch = 10 } = config.agents ?? {};
  const jobs = [];
  for (const [search, source] of Object.entries(p.sources)) {
    if (!source.ok) { say(`  ${search}: cannot run, ${source.reason}`); continue; }
    if (source.attested) continue;
    for (let i = 0; i < p.suspects.length; i += batch) jobs.push(async () => {
      const args = { search, source, endpoints: p.suspects.slice(i, i + batch), ws: p.ws, model, timeoutMs: timeoutSec * 1000 };
      const tries = [await hunt(args)];
      if (!tries[0].ok) { say(`  ${search}: ${tries[0].reason}; one retry`); tries.push(await hunt(args)); }
      const h = tries.at(-1);
      say(`  ${search} [${i / batch + 1}]: ${h.ok ? "done" : `FAILED, ${h.reason}`} in ${Math.round(h.ms / 1000)}s, ${h.toolCalls} look-ups`);
      return { ...h, ids: args.endpoints.map(e => e.id), costUsd: tries.reduce((n, x) => n + x.costUsd, 0), attempts: tries.length };
    });
  }
  const hunts = await pool(jobs, parallel);
  const bb = await openBlackboard(outDir);
  try {
    const boards = {};
    for (const e of p.suspects) {
      const mine = Object.fromEntries(Object.keys(SEARCHES).map(s => [s, hunts.find(h => h.search === s && h.ids.includes(e.id))]));
      boards[e.id] = await storeEvidence(bb, { endpoint: e, sources: p.sources, hunts: mine, ws: p.ws, log: p.logFor(e) });
    }
    const stats = { ms: Date.now() - t0, costUsd: hunts.reduce((n, h) => n + h.costUsd, 0), agentRuns: hunts.reduce((n, h) => n + h.attempts, 0), model };
    writeFileSync(join(outDir, "run.json"), JSON.stringify({ sha: p.sha, date: new Date().toISOString(), stats, boards, hunts }, null, 2));
    return await finish(bb, p, boards, outDir, stats, config);
  } finally { await bb.close(); }
}

/** Verdicts again from stored evidence only. Free, and needs no AI. */
export async function recheck(config, outDir) {
  if (!existsSync(join(outDir, "run.json"))) throw new Error(`No stored run in ${outDir}`);
  const stored = JSON.parse(readFileSync(join(outDir, "run.json"), "utf8"));
  outDir = resolve(outDir);
  const p = await prepare(config, outDir);
  if (p.sha !== stored.sha) throw new Error(`Evidence was gathered at ${stored.sha.slice(0, 8)} but the repo is at ${p.sha.slice(0, 8)}. Run again.`);
  const bb = await openBlackboard(outDir);
  try { return await finish(bb, p, stored.boards, outDir, stored.stats, config); } finally { await bb.close(); }
}

async function finish(bb, p, boards, outDir, stats, config) {
  const verdicts = [];
  mkdirSync(join(outDir, "graphs"), { recursive: true });
  for (const e of p.suspects) {
    const v = boards[e.id] ? await evaluate(bb, boards[e.id], { endpoint: e, ws: p.ws, log: p.logFor(e) })
      : { endpoint: e.id, verdict: "not-proven", reasons: ["no stored evidence"], proofs: [], findings: [], notes: [], completed: {} };
    if (v.board) await bb.call("bb_export", { blackboard_id: v.board, path: join(outDir, "graphs", `${v.board}.html`) });
    verdicts.push({ ...v, file: e.file, start: e.start, end: e.end, docStart: e.docStart, method: e.method });
  }
  const res = { sha: p.sha, window: { days: p.log.days }, stats, verdicts };
  writeFileSync(join(outDir, "verdicts.json"), JSON.stringify(res, null, 2));
  writePage(res, outDir, config.page);
  return res;
}
