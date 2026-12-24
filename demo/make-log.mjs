// Generates the SIMULATED access log: every endpoint gets traffic except the listed silent ones.
// usage: node demo/make-log.mjs <repo> <silent.json> <out.log> <start> <end>
import { readFileSync, writeFileSync } from "node:fs";
import { discoverRoutes } from "../src/routes.js";
const [repo, silentFile, out, start, end] = process.argv.slice(2);
const silent = new Set(JSON.parse(readFileSync(silentFile, "utf8")));
const { endpoints } = discoverRoutes(repo);
for (const s of silent) if (!endpoints.some(e => e.id === s)) throw new Error(`silent endpoint not in repo: ${s}`);
let seed = 20261224; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const live = endpoints.filter(e => !silent.has(e.id)).map((e, i) => ({ ...e, w: 1 / (1 + (i * 7919) % 97) }));
const total = live.reduce((n, e) => n + e.w, 0), M = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"], p2 = n => String(n).padStart(2, "0");
const lines = [], hit = (t, e) => { const d = new Date(t);
  lines.push([t, `10.0.0.${2 + Math.floor(rnd() * 40)} - - [${p2(d.getUTCDate())}/${M[d.getUTCMonth()]}/${d.getUTCFullYear()}:${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())} +0000] "${e.verb} /${e.uri} HTTP/1.1" ${rnd() < 0.98 ? 200 : 302} ${200 + Math.floor(rnd() * 9000)}`]); };
const t0 = Date.parse(start + "T00:00:00Z"), days = Math.round((Date.parse(end + "T00:00:00Z") - t0) / 864e5) + 1;
const at = d => t0 + d * 864e5 + (8 * 3600 + Math.floor(rnd() * 12 * 3600)) * 1000;
for (const e of live) hit(at(Math.floor(rnd() * days)), e); // everything live is seen at least once
for (let d = 0; d < days; d++) for (let i = 0; i < 120; i++) { let r = rnd() * total, k = 0; while ((r -= live[k].w) > 0 && k < live.length - 1) k++; hit(at(d), live[k]); }
lines.sort((a, b) => a[0] - b[0]);
writeFileSync(out, lines.map(l => l[1]).join("\n") + "\n");
console.log(`${lines.length} lines, ${days} days, ${live.length} live endpoints, ${silent.size} silent`);
