// The five rules again, but through the real Irys Blackboard server with made-up hunt results.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openBlackboard } from "../src/blackboard.js";
import { storeEvidence, evaluate } from "../src/evidence.js";
import { SEARCHES, resolveSources } from "../src/sources.js";
import { coverage } from "../src/hunter.js";
import { removeMethod } from "../src/pr.js";

let bb, ws;
const endpoint = { id: "GET a/b", file: "app/A.php", start: 1, end: 3, docStart: 1 };
const log = { days: 90, minDays: 90, hits: 0, longestGapDays: 0, unparsed: 0, outside: 0 };
const names = Object.keys(SEARCHES);
const sources = () => Object.fromEntries(names.map(s => [s, { ok: true, paths: ["ops"], files: [{ file: "ops/crontab", bytes: 9 }] }]));
const hunts = (findings = []) => Object.fromEntries(names.map((s, i) => [s, { ok: true, results: [{ endpoint: endpoint.id, searched: true, note: "looked", findings: i ? [] : findings }] }]));
const cron = { kind: "proof", file: "ops/crontab", line: 1, quote: "0 3 1 4 * fetch.sh a b", cadence: "daily", explanation: "x" };
const verdict = async (o = {}) => { const l = { ...log, ...o.log }; const id = await storeEvidence(bb, { endpoint, sources: sources(), hunts: hunts(), ws, ...o, log: l }); return evaluate(bb, id, { endpoint, ws, log: l }); };

before(async () => {
  ws = mkdtempSync(join(tmpdir(), "lr-ws-")); mkdirSync(join(ws, "ops"));
  writeFileSync(join(ws, "ops/crontab"), "0 3 1 4 * fetch.sh a b\n");
  bb = await openBlackboard(mkdtempSync(join(tmpdir(), "lr-bb-")));
});
after(() => bb.close());

test("all searches clean: gate opens, retire", async () => { const v = await verdict(); assert.equal(v.gate.converged, true); assert.equal(v.verdict, "retire"); });
test("confirmed proof: keep, and Irys marks the log claim disputed", async () => { const v = await verdict({ hunts: hunts([cron]) }); assert.equal(v.verdict, "keep"); assert.equal(v.gate.converged, false); });
test("proof with an invented quote: not proven", async () => assert.equal((await verdict({ hunts: hunts([{ ...cron, quote: "curl made/up" }]) })).verdict, "not-proven"));
test("yearly lead the AI calls daily: not proven, gate shut", async () => { const v = await verdict({ hunts: hunts([{ ...cron, kind: "lead" }]) }); assert.equal(v.verdict, "not-proven"); assert.equal(v.gate.converged, false); });
test("each search failing alone: not proven, gate shut", async () => {
  for (const s of names) {
    for (const bad of [{ ok: false, reason: "timed out", results: [] }, undefined, { ok: true, results: [] }, { ok: true, results: [{ endpoint: endpoint.id, searched: false, note: "could not", findings: [] }] }]) {
      const v = await verdict({ hunts: { ...hunts(), [s]: bad } });
      assert.equal(v.verdict, "not-proven", s); assert.equal(v.gate.converged, false, s);
    }
  }
});
test("missing source: not proven", async () => assert.equal((await verdict({ sources: { ...sources(), clients: { ok: false, reason: "source missing: clients" } } })).verdict, "not-proven"));
test("30-day log: not proven", async () => assert.equal((await verdict({ log: { days: 30 } })).verdict, "not-proven"));

test("sources must exist, or be signed off by a named person", () => {
  const r = resolveSources(ws, { sources: { schedules: { paths: ["ops"] }, clients: { paths: ["nope"] }, docs: { absent: "none" }, templates: { absent: "none", by: "Gokul" } } }, { ok: false, reason: "shallow" });
  assert.deepEqual(names.map(n => [n, r[n].ok]), [["schedules", true], ["dynamic_routes", false], ["templates", true], ["clients", false], ["docs", false], ["git_history", false]]);
});
test("an agent that did not open the files did not search", () => {
  const src = sources().schedules, read = f => [{ name: "Read", input: { file_path: join(ws, f) } }];
  assert.equal(coverage(src, [], ws).ok, false);
  assert.equal(coverage(src, read("other"), ws).ok, false);
  assert.equal(coverage(src, read("ops/crontab"), ws).ok, true);
});
test("removal takes the docblock and one blank line, nothing else", () => {
  assert.equal(removeMethod("a\n\n/** d */\nf() {\n}\n\ng\n", { docStart: 3, end: 5 }), "a\n\ng\n");
  assert.equal(removeMethod("a\n\n/** d */\nf() {\n}\n}\n", { docStart: 3, end: 5 }), "a\n}\n");
});
