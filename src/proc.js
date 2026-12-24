import { spawn } from "node:child_process";
/** Run a program without a shell. Resolves {code, stdout, stderr, timedOut}; never rejects. */
export function run(cmd, args, { cwd, input, timeoutMs = 120000 } = {}) {
  return new Promise(done => {
    const p = spawn(cmd, args, { cwd, windowsHide: true });
    let stdout = "", stderr = "", timedOut = false;
    const t = setTimeout(() => { timedOut = true; p.kill(); }, timeoutMs);
    p.stdout.setEncoding("utf8").on("data", d => (stdout += d));
    p.stderr.setEncoding("utf8").on("data", d => (stderr += d));
    p.on("error", e => { clearTimeout(t); done({ code: -1, stdout, stderr: String(e), timedOut }); });
    p.on("close", code => { clearTimeout(t); done({ code, stdout, stderr, timedOut }); });
    p.stdin.on("error", () => {}); p.stdin.end(input ?? "");
  });
}
export async function must(cmd, args, opts) {
  const r = await run(cmd, args, opts);
  if (r.code !== 0) throw new Error(`${cmd} ${args.slice(0, 3).join(" ")} failed (${r.timedOut ? "timeout" : r.code}): ${r.stderr.trim().slice(-600)}`);
  return r.stdout;
}
