// Endpoint discovery for CodeIgniter 4 "improved" auto-routing plus Routes.php.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { maskPhp, publicMethods } from "./php.js";

const VERB = /^(get|post|put|patch|delete|head|options)([A-Z]\w*)$/;

export function discoverRoutes(repo) {
  const dir = join(repo, "app", "Controllers");
  if (!existsSync(dir)) throw new Error(`No app/Controllers in ${repo}: only CodeIgniter 4 repos are supported`);
  const endpoints = [];
  for (const f of readdirSync(dir).filter(f => f.endsWith(".php")).sort()) {
    const src = readFileSync(join(dir, f), "utf8");
    const cls = /^\s*(abstract\s+)?(?:final\s+)?class\s+(\w+)/m.exec(maskPhp(src));
    if (!cls || cls[1] || ["BaseController", "Secure_Controller", "Persons"].includes(cls[2])) continue;
    for (const m of publicMethods(src)) {
      const v = VERB.exec(m.name);
      if (!v) continue;
      const action = v[2][0].toLowerCase() + v[2].slice(1);
      const uri = `${cls[2].toLowerCase()}/${action}`;
      endpoints.push({ id: `${v[1].toUpperCase()} ${uri}`, verb: v[1].toUpperCase(), uri, controller: cls[2], method: m.name,
        file: `app/Controllers/${f}`, start: m.start, end: m.end, docStart: m.docStart });
    }
  }
  return { endpoints, explicit: explicitRoutes(repo) };
}

const PLACEHOLDER = { any: ".*", segment: "[^/]+", num: "[0-9]+", alpha: "[a-zA-Z]+", alphanum: "[a-zA-Z0-9]+", hash: "[^/]+" };

function explicitRoutes(repo) {
  const f = join(repo, "app", "Config", "Routes.php");
  if (!existsSync(f)) return [];
  return readFileSync(f, "utf8").split("\n").flatMap((l, i) => {
    const m = /^\s*\$routes->(add|get|post|put|patch|delete)\(\s*'([^']*)'\s*,\s*'([^']*)'/.exec(l);
    if (!m) return [];
    const parts = m[2].replace(/^\/|\/$/g, "").split(/(\(:\w+\))/);
    const rx = parts.map(p => { const ph = /^\(:(\w+)\)$/.exec(p); return ph ? PLACEHOLDER[ph[1]] ?? "[^/]+" : p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("");
    return [{ verb: m[1] === "add" ? "*" : m[1].toUpperCase(), pattern: m[2], handler: m[3], line: i + 1, regex: new RegExp(`^${rx}$`, "i") }];
  });
}

/** Map one logged request to an auto-routed endpoint id, or null. */
export function matchRequest(routes, verb, path) {
  const v = verb === "HEAD" ? "GET" : verb;
  const p = path.split(/[?#]/)[0].replace(/^\/+/, "").replace(/^index\.php\/?/, "").replace(/\/+$/, "");
  let target = p;
  const ex = routes.explicit.find(r => (r.verb === "*" || r.verb === v) && r.regex.test(p));
  if (ex) {
    // An explicit route may point at an auto-routable method; credit that method.
    const [c, m] = ex.handler.split("/")[0].split("::");
    return routes.endpoints.find(e => e.controller === c && e.method.toLowerCase() === m?.toLowerCase())?.id ?? null;
  }
  const [c, a = "index"] = target.toLowerCase().split("/");
  return routes.endpoints.find(e => e.verb === v && e.uri.toLowerCase() === `${c}/${a}`)?.id ?? null;
}
