// npm run demo:video   replay of stored evidence for a screen recording. No AI. Enter moves to the next scene, q quits.
// Verdicts are recomputed from evidence/run-1 first. Every value shown is read from committed files, and a missing one stops it.
import { cpSync, existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { loadConfig, recheck } from "../src/engine.js";
import { discoverRoutes } from "../src/routes.js";
import { readLog } from "../src/logs.js";

const KEEP = "POST receivings/closePeriod", RETIRE = "GET customers/faxSheet", MISS = "POST loyalty_sync/record_tap";
const CONFIG = "demo/last-rites.json", RUN = "evidence/run-1", BLIND = "evidence/blind-1", WIDTH = 84;
const tty = process.stdin.isTTY && process.stdout.isTTY;

const need = (value, what, file) => { if (value === undefined || value === null || value === "") throw new Error(`missing value: ${what}, expected in ${file}`); return value; };
const read = f => { if (!existsSync(f)) throw new Error(`missing file: ${f}`); return JSON.parse(readFileSync(f, "utf8")); };
const paint = code => s => tty ? `\x1b[${code}m${s}\x1b[0m` : s;
const bold = paint("1"), dim = paint("37"), red = paint("1;91"), green = paint("1;92"), yellow = paint("1;93"), cyan = paint("96");
const wrap = (s, w = WIDTH - 4) => { const out = [""]; for (const word of s.split(/\s+/)) { if (out.at(-1) && out.at(-1).length + word.length + 1 > w) out.push(""); out[out.length - 1] += (out.at(-1) ? " " : "") + word; } return out; };
const para = (s, color = x => x) => wrap(s).map(l => `  ${color(l)}`);
const day = iso => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

async function load() {
  const config = loadConfig(CONFIG), out = join(".work", "demo-video");
  if (!existsSync(config.repo)) throw new Error("demo shop missing; run: npm run setup:demo");
  rmSync(out, { recursive: true, force: true });
  cpSync(RUN, out, { recursive: true });
  const res = await recheck(config, out), ws = join(out, "workspace");
  const verdict = (id, want) => {
    const v = need(res.verdicts.find(x => x.endpoint === id), `verdict for ${id}`, RUN);
    if (v.verdict !== want) throw new Error(`${id}: the replay gave "${v.verdict}", this demo expects "${want}"`);
    return v;
  };
  const keep = verdict(KEEP, "keep"), retire = verdict(RETIRE, "retire");
  const log = await readLog(config.log.file, config.log, discoverRoutes(ws));

  // The fixed dates: months from the quoted job line, day of the month from the worker that runs it.
  const months = /'months' => \[([\d, ]+)\]/, job = need(keep.proofs.find(p => months.test(p.text)), `proof with the job's months for ${KEEP}`, RUN);
  const url = need(keep.proofs.find(p => p.text.startsWith("$url")), `proof that builds the URL for ${KEEP}`, RUN);
  const dom = need(/date\('j'\) !== '(\d+)'/.exec(readFileSync(join(ws, url.file), "utf8"))?.[1], "day of the month the job runs", url.file);
  const dates = months.exec(job.text)[1].split(",").map(m => `${dom} ${new Date(Date.UTC(2000, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" })}`);

  const FULL = "Logs + text search (full path)", own = join(RUN, "score.json");
  if (!need(read(own).table?.[FULL]?.wrongDeletions, `"${FULL}" result`, own).includes(KEEP)) throw new Error(`${own} no longer says a full path search misses ${KEEP}`);

  const score = read(join(BLIND, "score.json")), blind = read(join(BLIND, "verdicts.json"));
  const miss = need(blind.verdicts?.find(v => v.endpoint === MISS), `verdict for ${MISS}`, join(BLIND, "verdicts.json"));
  const missKey = need(score.notProven?.find(x => x.endpoint === MISS)?.key, `answer key entry for ${MISS}`, join(BLIND, "score.json"));
  return {
    days: need(log.days, "days in the log", CONFIG), lines: log.lines, start: config.log.start, end: config.log.end,
    keepHits: need(log.hits.get(KEEP), `hits for ${KEEP}`, config.log.file), retireHits: need(log.hits.get(RETIRE), `hits for ${RETIRE}`, config.log.file),
    job, url, dates, keep, retire, pr: need(config.page?.prs?.[RETIRE], `pull request link for ${RETIRE}`, CONFIG), approver: config.approver,
    searches: Object.values(need(retire.completed, `searches for ${RETIRE}`, RUN)),
    rows: Object.entries(need(score.table, "score table", join(BLIND, "score.json"))), needed: need(score.needed, "needed count", join(BLIND, "score.json")),
    dead: need(score.dead, "dead count", join(BLIND, "score.json")), kept: need(score.kept, "kept count", join(BLIND, "score.json")),
    miss, missKey, missProof: need(miss.findings?.[0], `finding for ${MISS}`, join(BLIND, "verdicts.json")),
    missReason: need(miss.reasons?.[0], `reason for ${MISS}`, join(BLIND, "verdicts.json")),
  };
}

const scenes = d => [
  ["The logs say it is dead", [
    `  ${bold(KEEP)}`, "",
    `  ${red(`${d.keepHits} hits`)} in ${bold(`${d.days} days`)} of logs`, "",
    dim(`  ${day(d.start)} to ${day(d.end)}`),
    dim(`  ${d.lines.toLocaleString("en-GB")} log lines read`),
  ]],
  ["Proof of life", [
    `  ${bold(KEEP)}`, "",
    `  ${cyan(`${d.job.file}:${d.job.line}`)}`, ...para(d.job.text, yellow), "",
    `  Runs on ${bold(d.dates.join(" and "))}`, "",
    `  ${cyan(`${d.url.file}:${d.url.line}`)}`, ...para(d.url.text, yellow), "",
    dim("  The URL is joined from parts, so a search for the full path misses it."),
  ]],
  ["Verdict", [
    `  ${bold(KEEP)}`, "", `  ${green("KEEP")}`, "",
    `  ${d.keep.proofs.length} confirmed citations:`, ...d.keep.proofs.map(p => `    ${cyan(`${p.file}:${p.line}`)}`), "",
    dim("  Code checked each quote against the cited line and set the verdict."),
  ]],
  ["Verdict", [
    `  ${bold(RETIRE)}`, "", `  ${red("RETIRE")}`, "",
    `  ${d.retireHits} hits in ${d.days} days`,
    `  ${d.searches.filter(s => s.ok).length} of ${d.searches.length} searches finished`,
    ...para(d.retire.reasons.join("; ")), "",
    "  Removal pull request:", `  ${cyan(d.pr)}`, "",
    dim(`  Approver: ${d.approver}`),
  ]],
  ["Blind test written by Gemini", [
    bold(`  ${"Method".padEnd(42)}${"Wrong deletions".padEnd(19)}Dead but blocked`),
    ...d.rows.map(([name, t]) => (name === "Last Rites" ? green : x => x)(`  ${name.padEnd(42)}${`${t.wrongDeletions.length} of ${d.needed}`.padEnd(19)}${t.wronglyBlocked.length} of ${d.dead}`)), "",
    `  ${yellow("The miss:")} ${bold(MISS)}`,
    `  Answer key: ${d.missKey}. Last Rites: ${bold(d.miss.verdict.replace("-", " ").toUpperCase())}. It kept ${d.kept} of the ${d.needed} needed.`,
    `  ${cyan(`${d.missProof.file}:${d.missProof.line}`)}`, ...para(d.missProof.text, yellow),
    ...para(d.missReason.replace(`${d.missProof.file}:${d.missProof.line} `, "It ")),
  ]],
];

const banner = "Replay of stored evidence, simulated traffic";
const key = () => new Promise(done => process.stdin.once("data", b => done(String(b))));
let open = false;
const close = () => { if (open) { process.stdout.write("\x1b[?25h\x1b[?1049l"); process.stdin.setRawMode(false); process.stdin.pause(); open = false; } };
try {
  console.log(`${banner}. Rechecking citations and verdicts...`);
  const list = scenes(await load());
  if (tty) { process.stdin.setRawMode(true); process.stdout.write("\x1b[?1049h\x1b[?25l"); open = true; }
  for (const [i, [title, body]] of list.entries()) {
    if (tty) process.stdout.write("\x1b[2J\x1b[H");
    console.log(["", `  ${yellow(banner)}`, dim(`  ${"─".repeat(WIDTH - 4)}`), "", `  ${bold(title)}`, "", ...body, "", dim(`  ${i + 1}/${list.length}`)].join("\n"));
    if (!tty) continue;
    let k; do k = await key(); while (!/[\r\nq\x03]/.test(k));
    if (/[q\x03]/.test(k)) break;
  }
  close();
} catch (e) { close(); console.error(`demo:video: ${e.message}`); process.exitCode = 1; }
