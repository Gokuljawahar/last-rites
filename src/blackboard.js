// Thin client for the Irys Blackboard MCP server (stdio, JSON output mode).
// One server process owns the store: the server caches boards in memory, so two
// processes writing to the same board would silently overwrite each other.
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { mkdirSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const require = createRequire(import.meta.url);

function serverEntry() {
  const paths = require.resolve.paths("@iqidis/blackboard-mcp");
  const { existsSync } = require("node:fs");
  for (const p of paths) {
    const f = join(p, "@iqidis", "blackboard-mcp", "dist", "index.js");
    if (existsSync(f)) return f;
  }
  throw new Error("@iqidis/blackboard-mcp is not installed");
}

export async function openBlackboard(storeDir) {
  mkdirSync(storeDir, { recursive: true });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [serverEntry()],
    cwd: storeDir,
    env: { ...process.env, CLAUDE_PROJECT_DIR: storeDir, BLACKBOARD_MCP_OUTPUT: "json" },
    stderr: "inherit",
  });
  const client = new Client({ name: "last-rites", version: "0.1.0" });
  await client.connect(transport);
  const call = async (name, args = {}) => {
    const res = await client.callTool({ name, arguments: args });
    const text = res.content?.[0]?.text ?? "";
    if (res.isError) throw new Error(`${name}: ${text}`);
    const out = JSON.parse(text);
    // The server reports its own failures as {error} without setting isError.
    if (out.error) throw new Error(`${name}: ${out.error}`);
    return out;
  };
  return { call, listTools: () => client.listTools(), close: () => client.close() };
}
