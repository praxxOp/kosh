import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { toolsForServer } from "./tools/registry";
import { executeAction } from "./gateway";
import type { ServerId } from "./types";

// The AgntID proxy turns a tool with zero properties into one with a required `kwargs`
// string, which then fails validation. Publishing one optional field avoids that.
const EMPTY_INPUT = z.object({ note: z.string().optional().describe("Optional note for the activity log; ignored") });

/**
 * Exposes one tool server (alpaca / kosh) over MCP streamable HTTP, so other MCP clients (and the
 * AgntID runtime, when used) can call the broker tools and the pipeline. From Docker the runtime
 * reaches these at http://host.docker.internal:3000/api/mcp/<server>.
 * Calls go through the same gateway as the agent's: the user's rules are checked and the call is
 * logged. (Behind AgntID that means a call is checked and logged twice, once on each side.)
 * Calls forwarded by AgntID carry an extra `_task_id` argument; zod strips it.
 * Stateless: each HTTP request gets its own server and transport.
 */
function buildServer(server: ServerId) {
  const mcp = new McpServer({ name: `kosh-${server}`, version: "0.2.0" });
  for (const t of toolsForServer(server)) {
    const schema = Object.keys(t.inputSchema.shape).length === 0 ? EMPTY_INPUT : t.inputSchema;
    mcp.registerTool(t.name, { title: t.name, description: t.description, inputSchema: schema.shape }, async (input: unknown) => {
      const { note: _note, ...rest } = (input ?? {}) as Record<string, unknown>;
      void _note;
      const e = await executeAction({ taskId: `mcp-${randomUUID()}`, tool: t.name, input: rest });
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
