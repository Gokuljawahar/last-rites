// Stores findings as typed Irys entries and reads them back. The verdict is always
// computed from what was read back, never from what an agent just said.
import { SEARCHES } from "./sources.js";
import { confirmCitation, locate } from "./citations.js";
import { cadenceDays } from "./cadence.js";
import { decide } from "./verdict.js";

const tagVal = (tags, k) => tags.find(t => t.startsWith(k + ":"))?.slice(k.length + 1);

/** Turn one endpoint's hunt results into a board. Required searches are critical signals: they hold the gate. */
export async function storeEvidence(bb, { endpoint, sources, hunts, ws, log }) {
  const id = (await bb.call("bb_create", { task: `Is ${endpoint.id} still needed?` })).blackboard_id;
  const add = async e => (await bb.call("bb_add_entries", { blackboard_id: id, entries: [e], worker_id: e.worker ?? "last-rites" })).created_entries[0].id;
  const signals = {};
  for (const s of Object.keys(SEARCHES)) signals[s] = (await bb.call("bb_add_signal", { blackboard_id: id, signal_type: "question", priority: "critical", content: `Does anything in ${s} still need ${endpoint.id}?` })).signal.id;
  const claim = await add({ type: "analysis", label: "Logs suggest it is dead", content: `${log.hits} hits on ${endpoint.id} in ${log.days} days of access log.`, confidence: 0.5, tags: ["claim"] });

  for (const s of Object.keys(SEARCHES)) {
    const src = sources[s], h = hunts[s];
    const doc = (await bb.call("bb_add_document", { blackboard_id: id, name: s, text: src.ok ? src.files.map(f => f.file).join("\n") || src.attested : src.reason })).doc_id;
    const r = h?.results?.filter(x => x.endpoint === endpoint.id) ?? [];
    for (const f of r.flatMap(x => x.findings)) {
      const c = locate(ws, f, endpoint);
      const days = cadenceDays(f.quote, f.cadence);
      const eid = await add({ worker: `hunter:${s}`, type: c.ok ? "observation" : "gap", label: c.ok ? `${f.kind === "proof" ? "Proof of life" : "Lead"}: ${c.file.split("/").pop()}:${c.line}` : "Citation not confirmed",
        content: c.ok ? f.explanation : `${c.reason}. Claimed: ${f.explanation}`, confidence: c.ok ? (f.kind === "proof" ? 0.95 : 0.6) : 0.1,
        source: { document: String(f.file), section: `L${c.line ?? f.line}`, evidence: f.quote },
        tags: ["finding", `kind:${f.kind}`, `search:${s}`, `cadence:${f.cadence}`, `days:${days}`],
        contradicts_entries: c.ok && f.kind === "proof" ? [claim] : [] });
      const open = content => bb.call("bb_add_signal", { blackboard_id: id, signal_type: "source_gap", priority: "critical", content, origin_entry: eid });
      if (!c.ok) await open(`Unconfirmed citation ${f.file}:${f.line} for ${endpoint.id}`);
      else if (f.kind === "lead" && !(days <= log.days)) await open(`${c.file}:${c.line} may run less often than ${log.days} days of logs can show`);
    }
    const problem = !src.ok ? src.reason : src.attested ? null : !h ? "search did not run" : !h.ok ? h.reason
      : r.length !== 1 ? `agent returned ${r.length} results for this endpoint` : !r[0].searched ? `agent could not search: ${r[0].note}` : null;
    if (problem) await add({ type: "gap", label: `${s}: not finished`, content: problem, confidence: 1, tags: ["incomplete", `search:${s}`], source: { document: doc } });
    else {
      await bb.call("bb_mark_read", { blackboard_id: id, doc_id: doc });
      await add({ worker: `hunter:${s}`, type: "observation", label: `${s}: searched`, content: src.attested ?? r[0].note, confidence: 0.9, tags: ["complete", `search:${s}`],
        source: { document: doc, evidence: `${src.files.length} files` }, addresses_signals: [signals[s]] });
    }
  }
  return id;
}

/** Several searches often cite the same line. Keep one per line and kind, with the longest gap between runs. */
function dedupe(findings) {
  const by = new Map();
  for (const f of findings) {
    const k = [f.kind, f.confirmed, f.file, f.line].join("|"), old = by.get(k);
    if (!old) by.set(k, { ...f, foundBy: [f.search] });
    else { old.foundBy = [...new Set([...old.foundBy, f.search])]; old.cadenceDays = Math.max(old.cadenceDays, f.cadenceDays); }
  }
  return [...by.values()];
}

/** Re-read a stored board, re-check every citation against the repo, and decide. No AI. */
export async function evaluate(bb, boardId, { endpoint, ws, log }) {
  const st = await bb.call("bb_get_state", { blackboard_id: boardId, entry_status: "active,disputed,superseded", max_entries: 100000 });
  const gate = await bb.call("bb_convergence", { blackboard_id: boardId });
  const completed = {}, findings = [], notes = [];
  for (const e of st.entries) {
    const s = tagVal(e.tags, "search");
    if (e.tags.includes("incomplete")) completed[s] = { ok: false, reason: e.content };
    else if (e.tags.includes("complete")) { completed[s] ??= { ok: true }; notes.push({ search: s, note: e.content }); }
    else if (e.tags.includes("finding")) {
      const line = Number(e.source?.section?.slice(1));
      const c = confirmCitation(ws, { file: e.source?.document, line, quote: e.source?.evidence }, endpoint);
      findings.push({ search: s, kind: tagVal(e.tags, "kind"), confirmed: c.ok, reason: c.reason, cadenceDays: cadenceDays(e.source?.evidence ?? "", tagVal(e.tags, "cadence")),
        file: e.source?.document, line, text: c.text ?? e.source?.evidence, explanation: e.content });
    }
  }
  const unique = dedupe(findings);
  const decision = decide({ searches: Object.keys(SEARCHES), findings: unique, completed, log, gate: { converged: gate.converged, blockers: gate.blockers } });
  return { endpoint: endpoint.id, board: boardId, ...decision, findings: unique, completed, notes, gate: { converged: gate.converged, blockers: gate.blockers } };
}
