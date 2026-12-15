import type OpenAI from "openai";
import { z } from "zod";
import type { ToolDef } from "./types";
import { alpacaTools } from "./alpaca";
import { getPipeline } from "../pipeline";
import { getStore } from "../store";
import type { ServerId } from "../types";

const koshTools: ToolDef[] = [
  {
    server: "kosh",
    name: "kosh_run_pipeline",
    description:
      "Run the market-data pipeline: fetches live prices for the instrument universe (US T-bill ETFs, equities, crypto via Alpaca; Indian liquid funds via AMFI), scores them on yield vs volatility, marks which are eligible under the user's trading rules, and suggests an allocation.",
    inputSchema: z.object({ fresh: z.boolean().optional().describe("Force a new run instead of the last one (cached for 10 minutes)") }),
    run: async ({ fresh }) => {
      const r = await getPipeline(Boolean(fresh));
      return {
        ranAt: r.finishedAt,
        suggestedAllocation: r.allocation,
        us: r.us.map(({ symbol, name, kind, price, annualized, volatility, score, eligible, excludedBy }) => ({
          symbol,
          name,
          kind,
          price,
          annualizedPct: annualized?.toFixed(2),
          dailyVolPct: volatility?.toFixed(3),
          score: score.toFixed(2),
          eligible,
          excludedBy: excludedBy ? `${excludedBy.ruleId} ${excludedBy.ruleTitle}` : undefined,
        })),
        indiaReference: r.india.slice(0, 5).map(({ name, kind, annualized }) => ({ name, kind, annualizedPct: annualized?.toFixed(2) })),
      };
    },
  },
  {
    server: "kosh",
    name: "kosh_get_rules",
    description: "The user's trading rules that every order is checked against: which are on, and their limits.",
    inputSchema: z.object({}),
    run: async () => (await getStore().listRules()).filter((r) => r.enabled).map(({ id, title, description, params }) => ({ id, title, description, params })),
  },
];

const ALL_TOOLS: ToolDef[] = [...alpacaTools, ...koshTools];

export const toolByName = (name: string) => ALL_TOOLS.find((t) => t.name === name);

export const toolsForServer = (server: ServerId) => ALL_TOOLS.filter((t) => t.server === server);

/** OpenAI-format tool definitions (used via OpenRouter) generated from the zod schemas. */
export function openaiTools(): OpenAI.Chat.Completions.ChatCompletionTool[] {
  return ALL_TOOLS.map((t) => ({
    type: "function" as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: z.toJSONSchema(t.inputSchema) as Record<string, unknown>,
    },
  }));
}
