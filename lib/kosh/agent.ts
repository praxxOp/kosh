import OpenAI from "openai";
import { randomUUID } from "node:crypto";
import { openaiTools } from "./tools/registry";
import { executeAction } from "./gateway";
import { AgntidSession } from "./gateway/agntid";
import type { ActionEvent, Engine } from "./types";

/**
 * The agent loop, run against OpenRouter (OpenAI-compatible chat completions with tool calling).
 * Every tool call the model makes is routed through the gateway, which checks it against the user's rules.
 */

export type ChatTurn = { role: "user" | "assistant"; content: string };

export type AgentEvent =
  | { type: "task"; taskId: string; engine: Engine }
  | { type: "text"; delta: string }
  | { type: "status"; text: string }
  | { type: "action"; event: ActionEvent }
  | { type: "done"; stopReason: string | null }
  | { type: "error"; message: string };

export const MODEL = process.env.OPENROUTER_MODEL ?? "openai/gpt-4.1-mini";
const MAX_ITERATIONS = 12;

function client() {
  return new OpenAI({
    apiKey: process.env.OPENROUTER_API_KEY,
    baseURL: process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1",
    defaultHeaders: { "HTTP-Referer": "http://localhost:3000", "X-Title": "Kosh" },
  });
}

const SYSTEM = `You are Kosh, an AI trading agent connected to an Alpaca brokerage account (paper trading unless told otherwise) and to Kosh's market-data pipeline.
Tools: kosh_run_pipeline (scans live market data, scores instruments on yield vs volatility, marks which are eligible under the user's rules, suggests an allocation), kosh_get_rules (the user's trading rules), and the Alpaca tools (account, quotes, daily bars, positions, orders, placing orders).
How to invest: run the pipeline, check the account, then place one order per instrument in the suggested allocation. Size orders in USD from the account's cash. Unless the user names an amount, deploy at most 10% of the cash per request.
Every order is checked against the user's trading rules before it reaches the broker. If a call comes back BLOCKED, do not retry it or work around it: say in one line which rule blocked it, then carry on with what is allowed.
US stock and ETF market orders placed outside market hours are queued for the next open; crypto trades around the clock.
Style: short and plain, amounts in USD, no markdown tables. End with a one or two line summary of what you did.`;

type PendingCall = { id: string; name: string; args: string };

export async function* runAgent(opts: { taskId?: string; history: ChatTurn[] }): AsyncGenerator<AgentEvent> {
  const taskId = opts.taskId ?? randomUUID();
  const lastUser = [...opts.history].reverse().find((t) => t.role === "user")?.content ?? "";

  let agntid: AgntidSession | undefined;
  if (AgntidSession.isConfigured()) {
    yield { type: "status", text: "Opening AgntID task…" };
    agntid = await AgntidSession.open({ taskId, userId: process.env.AGNTID_USER_ID ?? "owner@kosh.local", prompt: lastUser });
    if (!agntid) yield { type: "status", text: "AgntID unreachable, Kosh's rule engine is enforcing." };
  }
  const engine: Engine = agntid ? "agntid" : "local";
  yield { type: "task", taskId, engine };

  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM },
    ...opts.history.map((t) => ({ role: t.role, content: t.content }) as OpenAI.Chat.Completions.ChatCompletionMessageParam),
  ];
  const tools = openaiTools();
  const openai = client();

  try {
    for (let i = 0; i < MAX_ITERATIONS; i++) {
      const stream = await openai.chat.completions.create({
        model: MODEL,
        messages,
        tools,
        tool_choice: "auto",
        stream: true,
        temperature: 0.2,
        max_tokens: 2048,
      });

      let text = "";
      const calls: PendingCall[] = [];
      let finish: string | null = null;
      for await (const chunk of stream) {
        const choice = chunk.choices?.[0];
        if (!choice) continue;
        const delta = choice.delta;
        if (delta?.content) {
          text += delta.content;
          yield { type: "text", delta: delta.content };
        }
        for (const tc of delta?.tool_calls ?? []) {
          const idx = tc.index ?? calls.length;
          calls[idx] ??= { id: tc.id ?? `call_${idx}`, name: "", args: "" };
          if (tc.id) calls[idx].id = tc.id;
          if (tc.function?.name) calls[idx].name = tc.function.name;
          if (tc.function?.arguments) calls[idx].args += tc.function.arguments;
        }
        if (choice.finish_reason) finish = choice.finish_reason;
      }

      const toolCalls = calls.filter(Boolean);
      if (toolCalls.length === 0) {
        yield { type: "done", stopReason: finish };
        return;
      }

      messages.push({
        role: "assistant",
        content: text || null,
        tool_calls: toolCalls.map((c) => ({ id: c.id, type: "function" as const, function: { name: c.name, arguments: c.args || "{}" } })),
      });

      for (const c of toolCalls) {
        let input: Record<string, unknown> = {};
        try {
          input = c.args.trim() ? (JSON.parse(c.args) as Record<string, unknown>) : {};
        } catch {
          messages.push({ role: "tool", tool_call_id: c.id, content: "ERROR: tool arguments were not valid JSON. Call the tool again with valid JSON." });
          continue;
        }
        const event = await executeAction({ taskId, tool: c.name, input, agntid });
        yield { type: "action", event };
        messages.push({ role: "tool", tool_call_id: c.id, content: toolResultText(event) });
      }
    }
    yield { type: "done", stopReason: "max_iterations" };
  } catch (e) {
    const msg = e instanceof OpenAI.APIError ? `OpenRouter error ${e.status}: ${e.message}` : (e as Error).message;
    yield { type: "error", message: msg };
  } finally {
    await agntid?.close();
  }
}

function toolResultText(e: ActionEvent): string {
  switch (e.decision) {
    case "allowed":
      return JSON.stringify(e.output ?? { ok: true });
    case "blocked":
      return `BLOCKED by the user's trading rules${e.ruleId ? ` (${e.ruleId} ${e.ruleTitle})` : ""}: ${e.reason ?? ""}. Do not retry this action.`;
    default:
      return `ERROR: ${e.reason ?? "tool failed"}`;
  }
}
