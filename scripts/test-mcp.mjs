// Smoke test for Kosh's MCP endpoints (/api/mcp/alpaca, /api/mcp/kosh).
//   node scripts/test-mcp.mjs [server] [baseUrl]
//   node scripts/test-mcp.mjs kosh http://localhost:3000
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const server = process.argv[2] ?? "kosh";
const base = process.argv[3] ?? "http://localhost:3000";
const url = new URL(`${base}/api/mcp/${server}`);

const client = new Client({ name: "kosh-smoke", version: "0.1.0" });
await client.connect(new StreamableHTTPClientTransport(url));
const { tools } = await client.listTools();
console.log(`${server}: ${tools.length} tools →`, tools.map((t) => t.name).join(", "));

const probe = { alpaca: ["alpaca_get_account", {}], kosh: ["kosh_get_rules", {}] }[server];
if (probe) {
  // AgntID injects _task_id into every forwarded call; the server must ignore it.
  const res = await client.callTool({ name: probe[0], arguments: { ...probe[1], _task_id: "smoke-task" } });
  const text = res.content?.find((c) => c.type === "text")?.text ?? "";
  console.log(`${probe[0]} →`, res.isError ? `ERROR ${text}` : text.slice(0, 200));
}
await client.close();
