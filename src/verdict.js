// The verdict. No AI, no I/O: stored findings in, decision out.
// Order matters: anything short of a full pass falls through to "not-proven".
export const RETIRE = "retire", KEEP = "keep", NOT_PROVEN = "not-proven";

/**
 * @param searches  required search names
 * @param findings  [{search, kind: "proof"|"lead", confirmed, cadenceDays, file, line, reason}]
 * @param completed Map/obj search -> {ok, reason}
 * @param log       {days, minDays, hits, longestGapDays, unparsed, outside}
 * @param gate      {converged, blockers} from the Irys convergence check
 */
export function decide({ searches, findings, completed, log, gate }) {
  const proofs = findings.filter(f => f.kind === "proof" && f.confirmed === true);
  if (proofs.length) return { verdict: KEEP, reasons: proofs.map(p => `${p.file}:${p.line}`), proofs };

  const missing = [];
  if (!Array.isArray(searches) || searches.length === 0) missing.push("no required searches were defined");
  for (const s of searches ?? []) {
    const c = completed?.[s];
    if (!c || c.ok !== true) missing.push(`search "${s}" did not finish: ${c?.reason ?? "no result stored"}`);
  }
  for (const f of findings) {
    if (f.confirmed !== true) missing.push(`unconfirmed ${f.kind} from "${f.search}": ${f.reason ?? "citation not confirmed"}`);
    else if (!(f.cadenceDays <= log?.days))
      missing.push(`${f.file}:${f.line} points to a caller that runs ${Number.isFinite(f.cadenceDays) ? `every ${f.cadenceDays} days` : "at an unknown interval"}; ${log?.days ?? 0} days of logs cannot rule it out`);
  }
  if (!log || log.hits !== 0) missing.push("access log does not show zero hits");
  if (!log || !(log.days >= log.minDays)) missing.push(`log window is ${log?.days ?? 0} days, minimum is ${log?.minDays ?? "unset"}`);
  if (log && !(log.longestGapDays <= 1)) missing.push(`log has a hole of ${log.longestGapDays} days`);
  if (log && !(log.unparsed === 0)) missing.push(`${log.unparsed} log lines could not be read`);
  if (log && !(log.outside === 0)) missing.push(`${log.outside} log lines fall outside the declared window`);
  if (!gate || gate.converged !== true) missing.push(`Irys gate is shut: ${(gate?.blockers ?? ["no gate result"]).join("; ")}`);
  return missing.length ? { verdict: NOT_PROVEN, reasons: missing, proofs: [] } : { verdict: RETIRE, reasons: ["every required search finished with no proof of life"], proofs: [] };
}
