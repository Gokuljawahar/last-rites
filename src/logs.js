import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { matchRequest } from "./routes.js";

const LINE = /^\S+ \S+ \S+ \[([^\]]+)\] "([A-Z]+) (\S+)[^"]*" (\d{3})/;
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const DAY = 86400e3;

export function parseClfDate(s) {
  const m = /^(\d{2})\/(\w{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})$/.exec(s);
  if (!m || !MONTHS.includes(m[2])) return NaN;
  const off = (m[7] === "-" ? -1 : 1) * (+m[8] * 60 + +m[9]) * 60e3;
  return Date.UTC(+m[3], MONTHS.indexOf(m[2]), +m[1], +m[4], +m[5], +m[6]) - off;
}

/** Inclusive number of days between two YYYY-MM-DD dates. */
export function windowDays(start, end) {
  const a = Date.parse(`${start}T00:00:00Z`), b = Date.parse(`${end}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  return Math.round((b - a) / DAY) + 1;
}

/** Longest run of whole days without a single line, inside the declared window. */
function longestGap(days, start, n) {
  let worst = 0, run = 0; const t0 = Date.parse(`${start}T00:00:00Z`);
  for (let i = 0; i < n; i++) { run = days.has(new Date(t0 + i * DAY).toISOString().slice(0, 10)) ? 0 : run + 1; worst = Math.max(worst, run); }
  return worst;
}

export async function readLog(file, { start, end }, routes) {
  const hits = new Map(routes.endpoints.map(e => [e.id, 0]));
  const days = new Set(); let lines = 0, unparsed = 0, outside = 0;
  const cache = new Map();
  for await (const l of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
    if (!l) continue;
    lines++;
    const m = LINE.exec(l), t = m && parseClfDate(m[1]);
    if (!m || !Number.isFinite(t)) { unparsed++; continue; }
    const day = new Date(t).toISOString().slice(0, 10);
    if (day < start || day > end) { outside++; }
    days.add(day);
    const key = `${m[2]} ${m[3].split("?")[0]}`;
    if (!cache.has(key)) cache.set(key, matchRequest(routes, m[2], m[3]));
    const id = cache.get(key);
    if (id) hits.set(id, hits.get(id) + 1);
  }
  const n = windowDays(start, end);
  return { hits, lines, unparsed, outside, days: n, longestGapDays: longestGap(days, start, n) };
}
