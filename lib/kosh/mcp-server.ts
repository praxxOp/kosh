import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { toolsForServer } from "./tools/registry";
import { executeAction } from "./gateway";
import type { ServerId } from "./types";

/**
 * Exposes one tool server (alpaca / kosh) over MCP streamable HTTP, so other agents and MCP clients
 * can call the broker tools and the pipeline. Calls go through the same gateway as the agent's:
 * the user's rules are checked and the call is logged.
 * Stateless: each HTTP request gets its own server and transport.
 */
function buildServer(server: ServerId) {
  const mcp = new McpServer({ name: `kosh-${server}`, version: "0.3.0" });
  for (const t of toolsForServer(server)) {
    mcp.registerTool(t.name, { title: t.name, description: t.description, inputSchema: t.inputSchema.shape }, async (input: unknown) => {
      const e = await executeAction({ taskId: `mcp-${randomUUID()}`, tool: t.name, input: (input ?? {}) as Record<string, unknown> });
      if (e.decision === "allowed") return { content: [{ type: "text" as const, text: JSON.stringify(e.output) }] };
      const text = e.decision === "blocked" ? `BLOCKED by ${e.ruleId ?? ""} ${e.ruleTitle ?? ""}: ${e.reason ?? ""}`.replace(/\s+/g, " ") : (e.reason ?? "Tool failed");
      return { isError: true, content: [{ type: "text" as const, text }] };
    });
  }
  return mcp;
}

export function buildMcpHandler(server: ServerId) {
  return async (req: Request) => {
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await buildServer(server).connect(transport);
    return transport.handleRequest(req);
  };
}
