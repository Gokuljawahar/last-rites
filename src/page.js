// The evidence page: one static file, no scripts, no external requests.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const NAME = { keep: "Keep", "not-proven": "Not proven", retire: "Retire" };
const every = d => d >= 366 ? "yearly" : d >= 184 ? "half-yearly" : d >= 92 ? "quarterly" : d >= 28 ? "monthly" : d >= 7 ? "weekly" : "daily";

/** Chance that a log of this length contains no run of a once-a-year job whose date is unrelated to it. */
export const yearlyMissChance = days => Math.max(0, 365 - days) / 365;

export function writePage(res, outDir, { repoUrl, score, blind, first, simulated, prs = {} } = {}) {
  const link = (f, l) => repoUrl && !f.startsWith(".last-rites/") ? `<a href="${esc(`${repoUrl}/blob/${res.sha}/${f}#L${l}`)}">${esc(f)}:${l}</a>` : `${esc(f)}:${l}`;
  const item = v => `<article class="${v.verdict}"><h3>${esc(v.endpoint)}</h3>
${v.verdict === "keep" ? v.proofs.map(p => `<figure><figcaption>${link(p.file, p.line)} ${Number.isFinite(p.cadenceDays) ? `<span>runs ${every(p.cadenceDays)}</span>` : ""}</figcaption><pre>${esc(p.text)}</pre><p>${esc(p.explanation)}</p></figure>`).join("\n")
  : `<ul>${v.reasons.map(r => `<li>${esc(r)}</li>`).join("")}</ul>`}
${prs[v.endpoint] ? `<p><a href="${esc(prs[v.endpoint])}">Pull request, waiting for approval</a></p>` : ""}
<details><summary>What each search looked at</summary><dl>${v.notes.map(n => `<dt>${esc(n.search.replace("_", " "))}</dt><dd>${esc(n.note)}</dd>`).join("")}</dl></details>
${v.board ? `<p><a href="graphs/${esc(v.board)}.html">Open the Irys evidence graph</a></p>` : ""}</article>`;
  const group = k => { const l = res.verdicts.filter(v => v.verdict === k).sort((a, b) => (b.endpoint === first) - (a.endpoint === first)); return l.length ? `<section><h2>${NAME[k]} <span>${l.length}</span></h2>${l.map(item).join("\n")}</section>` : ""; };
  const scores = (score, title, note) => score ? `<section><h2>${title}</h2><div class="scroll"><table><thead><tr><th>Method<th>Wrong deletions<th>Dead but blocked</tr></thead><tbody>${Object.entries(score.table).map(([n, t]) =>
    `<tr><td>${esc(n)}<td>${t.wrongDeletions.length} of ${score.needed}<td>${t.wronglyBlocked.length} of ${score.dead}</tr>`).join("")}</tbody></table></div>${note}</section>` : "";
  const table = scores(score, "Compared with simpler methods", "<p>A wrong deletion is an endpoint cleared for removal that is still needed.</p>");
  const blindTable = blind ? scores(blind.score, esc(blind.title), `<p>A wrong deletion is an endpoint cleared for removal that is still needed.</p>${blind.notes.map(n => `<p>${esc(n)}</p>`).join("")}<p><a href="${esc(blind.href)}">See the blind test evidence</a></p>`) + "<h2>Our own benchmark</h2>" : "";
  writeFileSync(join(outDir, "index.html"), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Last Rites: evidence</title><style>
:root{color-scheme:light dark;--bg:#f7f7f4;--fg:#1d2321;--dim:#5d6863;--line:#d5d9d4;--card:#fff;--keep:#a13a1f;--retire:#23694a;--not-proven:#80600c;--a:#1c5a86}
@media(prefers-color-scheme:dark){:root{--bg:#151918;--fg:#e6eae7;--dim:#9ba7a1;--line:#313936;--card:#1d2321;--keep:#f0977b;--retire:#7fcfa6;--not-proven:#e3c066;--a:#8cc3ea}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,sans-serif}main{max-width:52rem;margin:auto;padding:2.5rem 1.25rem 4rem}
h1{font-size:2rem;line-height:1.2;margin:0 0 .5rem}h2{font-size:1.3rem;margin:2.5rem 0 .75rem}h2 span,figcaption span{color:var(--dim);font-weight:400}h3{font:600 1rem ui-monospace,Consolas,monospace;margin:0 0 .5rem;overflow-wrap:anywhere}
a{color:var(--a)}article{background:var(--card);border:1px solid var(--line);border-radius:6px;padding:1rem 1.1rem;margin:0 0 .75rem}article.keep h3{color:var(--keep)}article.retire h3{color:var(--retire)}article.not-proven h3{color:var(--not-proven)}
figure{margin:0 0 1rem}figcaption{font-size:.9rem;overflow-wrap:anywhere}pre{margin:.3rem 0;padding:.6rem .7rem;background:var(--bg);border-radius:4px;white-space:pre-wrap;overflow-wrap:anywhere;font:.85rem/1.5 ui-monospace,Consolas,monospace}p,ul{margin:.4rem 0}summary{cursor:pointer;color:var(--dim)}dt{font-weight:600;margin-top:.6rem}dd{margin:0;overflow-wrap:anywhere}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:.5rem .8rem .5rem 0;border-bottom:1px solid var(--line)}tbody tr:last-child{font-weight:600}.note{color:var(--dim)}</style><main>
<h1>Last Rites</h1>${blindTable}<p>${res.verdicts.length} endpoints had no traffic in ${res.window.days} days. Agents looked for proof that each one is still needed. Code checked every citation and set every verdict.</p>
${simulated ? `<p class="note">${esc(simulated)}</p>` : ""}
${res.window.days < 365 ? `<p>A ${res.window.days}-day log misses a job that runs once a year about ${Math.round(yearlyMissChance(res.window.days) * 100)}% of the time: (365 − ${res.window.days}) / 365, if the job's date is unrelated to the log window.</p>` : ""}
${group("keep")}${group("not-proven")}${group("retire")}${table}
<p class="note">Commit ${esc(res.sha.slice(0, 12))}. ${res.stats.agentRuns} agent runs, ${Math.round(res.stats.ms / 1000)} seconds, $${res.stats.costUsd.toFixed(2)} at list price.</p></main></html>`);
}
