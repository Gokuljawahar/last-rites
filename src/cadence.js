// How often something runs, in days. The plain-code half of the log window rule.
export const CADENCE_DAYS = { hourly: 1, daily: 1, weekly: 7, monthly: 31, quarterly: 92, "half-yearly": 184, yearly: 366, unknown: Infinity };

function expand(field, lo, hi) {
  const out = new Set();
  for (const part of field.split(",")) {
    const m = /^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/.exec(part);
    if (!m) return null;
    let [a, b] = m[1] === "*" ? [lo, hi] : m[1].split("-").map(Number);
    if (b === undefined) b = m[2] ? hi : a;
    for (let i = a; i <= b; i += Number(m[2] || 1)) out.add(i);
  }
  return out;
}
const NAMES = { jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12,sun:0,mon:1,tue:2,wed:3,thu:4,fri:5,sat:6 };
const num = f => f.toLowerCase().replace(/[a-z]{3}/g, n => NAMES[n] ?? n);

/** Longest gap in days between two runs of a cron line, or null if it is not one. */
export function cronGapDays(line) {
  const s = line.trim();
  const alias = /^@(yearly|annually|monthly|weekly|daily|midnight|hourly)\b/.exec(s);
  if (alias) return { yearly: 366, annually: 366, monthly: 31, weekly: 7 }[alias[1]] ?? 1;
  const f = s.split(/\s+/);
  if (f.length < 6 || !f.slice(0, 5).every(x => /^[\d*,\/\-a-zA-Z]+$/.test(x)) || !/^[\d*]/.test(f[0])) return null;
  const dom = expand(f[2], 1, 31), mon = expand(num(f[3]), 1, 12), dow = expand(num(f[4]), 0, 7);
  if (!dom || !mon || !dow || !expand(f[0], 0, 59) || !expand(f[1], 0, 23)) return null;
  if (dow.has(7)) dow.add(0);
  const domAny = f[2].startsWith("*"), dowAny = f[4].startsWith("*");
  let last = null, worst = 0;
  // 8 years covers every leap-day schedule.
  for (let t = Date.UTC(2024, 0, 1), e = Date.UTC(2032, 0, 1); t < e; t += 86400e3) {
    const d = new Date(t);
    if (!mon.has(d.getUTCMonth() + 1)) continue;
    const a = dom.has(d.getUTCDate()), b = dow.has(d.getUTCDay());
    if (domAny || dowAny ? a && b : a || b) { if (last !== null) worst = Math.max(worst, (t - last) / 86400e3); last = t; }
  }
  return last === null ? null : worst || Infinity;
}

/** Cron syntax in the cited line beats whatever the AI said. */
export function cadenceDays(quote, claimed) {
  return cronGapDays(quote) ?? CADENCE_DAYS[claimed] ?? Infinity;
}
