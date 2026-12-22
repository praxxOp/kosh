import { randomUUID } from "node:crypto";
import type { ActionEvent } from "../types";
import { toolByName } from "../tools/registry";
import { getAccount, getPositions } from "../tools/alpaca";
import { evaluate, needsPortfolioState, type EvalContext } from "../policy/rules";
import { getStore } from "../store";

/**
 * Every tool call the agent (or an MCP client) makes goes through here.
 *   1. The user's trading rules are evaluated (an order also reads the account and positions).
 *   2. Blocked calls never reach the broker.
 *   3. Allowed calls run.
 * Every attempt, allowed or not, is written to the activity log.
 */

export interface ExecRequest {
  taskId: string;
  tool: string;
  input: Record<string, unknown>;
}

async function portfolioState(): Promise<Pick<EvalContext, "account" | "positions">> {
  if (!process.env.ALPACA_API_KEY) return {};
  try {
    const [account, positions] = await Promise.all([getAccount(), getPositions()]);
    return { account: { cash: account.cash, portfolioValue: account.portfolioValue }, positions };
  } catch {
    return {};
  }
}

export async function executeAction(req: ExecRequest): Promise<ActionEvent> {
  const store = getStore();
  const def = toolByName(req.tool);
  const base: ActionEvent = {
    id: randomUUID(),
    taskId: req.taskId,
    ts: new Date().toISOString(),
    server: def?.server ?? "kosh",
    tool: req.tool,
    input: req.input,
    decision: "allowed",
  };
  const finish = async (e: ActionEvent) => {
    await store.appendAudit(e);
    return e;
  };

  if (!def) return finish({ ...base, decision: "error", reason: `Unknown tool ${req.tool}` });

  const rules = await store.listRules();
  const state = needsPortfolioState(req.tool) ? await portfolioState() : {};
  const verdict = evaluate(rules, { server: def.server, tool: req.tool, input: req.input, ...state });
  if (verdict.decision === "blocked") {
    return finish({ ...base, decision: "blocked", ruleId: verdict.ruleId, ruleTitle: verdict.ruleTitle, reason: verdict.reason });
  }

  const parsed = def.inputSchema.safeParse(req.input);
  if (!parsed.success) return finish({ ...base, decision: "error", reason: `Invalid input: ${parsed.error.issues.map((i) => i.message).join("; ")}` });
  try {
    return finish({ ...base, decision: "allowed", output: await def.run(parsed.data as Record<string, unknown>) });
  } catch (err) {
    return finish({ ...base, decision: "error", reason: (err as Error).message });
  }
}
