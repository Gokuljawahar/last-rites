import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decide } from "../src/verdict.js";
import { cronGapDays, cadenceDays } from "../src/cadence.js";
import { confirmCitation } from "../src/citations.js";
import { publicMethods } from "../src/php.js";
import { yearlyMissChance } from "../src/page.js";
import { windowDays, parseClfDate } from "../src/logs.js";

const clean = () => ({ searches: ["a", "b"], findings: [], completed: { a: { ok: true }, b: { ok: true } },
  log: { days: 90, minDays: 90, hits: 0, longestGapDays: 0, unparsed: 0, outside: 0 }, gate: { converged: true, blockers: [] } });
const f = x => ({ search: "a", kind: "lead", confirmed: true, cadenceDays: 1, file: "x", line: 1, ...x });

test("clean pass retires", () => assert.equal(decide(clean()).verdict, "retire"));

test("rule 1: a rarer-than-window caller blocks, a covered one does not", () => {
  for (const [days, want] of [[366, "not-proven"], [Infinity, "not-proven"], [NaN, "not-proven"], [undefined, "not-proven"], [91, "not-proven"], [90, "retire"]])
    assert.equal(decide({ ...clean(), findings: [f({ cadenceDays: days })] }).verdict, want, String(days));
});
test("rule 1: cron syntax beats the AI's claim", () => {
  assert.equal(cronGapDays("0 3 1 4 * curl x"), 366);
  assert.equal(cronGapDays("0 5 1 1,4,7,10 * curl x"), 92);
  assert.equal(cronGapDays("*/5 * * * * curl x"), 1);
  assert.equal(cronGapDays("0 0 * * MON curl x"), 7);
  assert.equal(cronGapDays("@yearly curl x"), 366);
  assert.equal(cronGapDays("see the finance team about this"), null);
  assert.equal(cadenceDays("0 3 1 4 * curl x", "daily"), 366);
  assert.equal(cadenceDays("no idea", "bogus"), Infinity);
});
test("rule 2: one confirmed proof keeps, even if everything else is broken", () => {
  assert.equal(decide({ ...clean(), completed: {}, gate: null, findings: [f({ kind: "proof" })] }).verdict, "keep");
});
test("rule 3: unconfirmed proof never keeps and never retires", () => {
  for (const confirmed of [false, undefined, "yes"])
    assert.equal(decide({ ...clean(), findings: [f({ kind: "proof", confirmed })] }).verdict, "not-proven");
});
test("rule 3: citations are checked against the real file", () => {
  const root = mkdtempSync(join(tmpdir(), "lr-")); mkdirSync(join(root, "ops"));
  writeFileSync(join(root, "ops/crontab"), "# jobs\n0 3 1 4 *  curl /reports/annualTax\n");
  writeFileSync(join(root, "..", "lr-outside.txt"), "secret text here\n");
  const ok = c => confirmCitation(root, c).ok;
  assert.equal(ok({ file: "ops/crontab", line: 2, quote: "0 3 1 4 * curl /reports/annualTax" }), true);
  assert.equal(ok({ file: "ops/crontab", line: 1, quote: "curl /reports/annualTax" }), false);
  assert.equal(ok({ file: "ops/crontab", line: 99, quote: "curl /reports/annualTax" }), false);
  assert.equal(ok({ file: "ops/nope", line: 1, quote: "curl /reports" }), false);
  assert.equal(ok({ file: "../lr-outside.txt", line: 1, quote: "secret text here" }), false);
  assert.equal(ok({ file: "ops/crontab", line: 2, quote: "" }), false);
  assert.equal(confirmCitation(root, { file: "ops/crontab", line: 2, quote: "curl /reports/annualTax" }, { file: "ops/crontab", docStart: 1, end: 3 }).ok, false);
});
test("rule 4: any single missing or broken input refuses", () => {
  const broken = {
    "failed search": { completed: { a: { ok: true }, b: { ok: false, reason: "timeout" } } },
    "absent search": { completed: { a: { ok: true } } }, "no completed": { completed: undefined },
    "no searches": { searches: [] }, "undefined searches": { searches: undefined },
    "gate shut": { gate: { converged: false, blockers: ["x"] } }, "no gate": { gate: undefined }, "no log": { log: undefined },
    "short window": { log: { ...clean().log, days: 30 } }, "no minimum": { log: { ...clean().log, minDays: undefined } },
    "hits": { log: { ...clean().log, hits: 1 } }, "hole": { log: { ...clean().log, longestGapDays: 5 } },
    "unparsed": { log: { ...clean().log, unparsed: 3 } }, "outside window": { log: { ...clean().log, outside: 3 } },
    "log stats missing": { log: { days: 90, minDays: 90, hits: 0 } },
  };
  for (const [name, x] of Object.entries(broken)) assert.equal(decide({ ...clean(), ...x }).verdict, "not-proven", name);
});
test("log window arithmetic", () => {
  assert.equal(windowDays("2026-09-22", "2026-12-20"), 90);
  assert.equal(windowDays("2026-12-20", "2026-09-22"), 0);
  assert.equal(windowDays("junk", "2026-09-22"), 0);
  assert.equal(new Date(parseClfDate("01/Oct/2026:01:00:00 +0530")).toISOString(), "2026-09-30T19:30:00.000Z");
});
test("php method ranges ignore braces in strings, comments and heredocs", () => {
  const src = "<?php\nclass A {\n    /** doc } */\n    public function getX() {\n        $a = '}'; // }\n        $b = <<<T\n}\nT;\n        return \"{$a}\";\n    }\n\n    public function postY(): void\n    {\n    }\n}\n";
  assert.deepEqual(publicMethods(src), [{ name: "getX", start: 4, end: 10, docStart: 3 }, { name: "postY", start: 12, end: 14, docStart: 12 }]);
});
test("chance that a log misses a yearly job", () => {
  assert.equal(yearlyMissChance(90), 275 / 365);
  assert.equal(yearlyMissChance(400), 0);
});
