import type { ServerId, TradingRule } from "../types";
import { usd } from "../labels";

/**
 * The trading rules every order is checked against before it reaches the broker.
 * The built-in rules below can be switched off or tuned; users add their own from the Rules page.
 */
export const DEFAULT_RULES: TradingRule[] = [
  {
    id: "R1",
    title: "Approved instruments only",
    description: "Buy orders may only go into instruments on this list. Selling is always allowed.",
    category: "money",
    enabled: true,
    params: { allowedSymbols: ["SGOV", "BIL", "USFR", "SHV"] },
    source: "board",
  },
  {
    id: "R2",
    title: "No crypto, leverage or margin",
    description: "Blocks crypto pairs and leveraged ETFs, and any order larger than the cash on hand (the broker offers margin).",
    category: "money",
    enabled: true,
    params: { leveragedSymbols: ["TQQQ", "SQQQ", "UPRO", "SPXL", "SOXL", "TSLL", "NVDL"] },
    source: "board",
  },
  {
    id: "R3",
    title: "Max 40% in one position",
    description: "Concentration limit per instrument, measured against total portfolio value.",
    category: "money",
    enabled: true,
    params: { maxPctPerFund: 40 },
    source: "board",
  },
  {
    id: "R4",
    title: "Max order size",
    description: "Any single order above this amount is blocked.",
    category: "money",
    enabled: true,
    params: { maxNotionalUsd: 10_000 },
    source: "board",
  },
  {
    id: "R5",
    title: "Least privilege on the broker",
    description: "The agent can only use these broker actions. Liquidate-all and cancel-all stay out of reach.",
    category: "access",
    enabled: true,
    params: {
      allowedBrokerTools: [
        "alpaca_get_account",
        "alpaca_get_quote",
        "alpaca_get_bars",
        "alpaca_get_positions",
        "alpaca_get_orders",
        "alpaca_place_order",
      ],
    },
    source: "board",
  },
];

export const BUILT_IN_IDS = new Set(DEFAULT_RULES.map((r) => r.id));

/** The broker tools that send an order. */
export const ORDER_TOOLS: ReadonlySet<string> = new Set(["alpaca_place_order", "alpaca_place_crypto_order"]);

export interface EvalContext {
  server: ServerId;
  tool: string;
  input: Record<string, unknown>;
  account?: { cash: number; portfolioValue: number };
  positions?: { symbol: string; marketValue: number }[];
}

export interface EvalResult {
  decision: "allowed" | "blocked";
  ruleId?: string;
  ruleTitle?: string;
  reason?: string;
}

/** Evaluate rules in order; the first rule that fires blocks the call. */
export function evaluate(rules: TradingRule[], ctx: EvalContext): EvalResult {
  const rule = (id: string) => rules.find((r) => r.id === id && r.enabled);
  const block = (r: TradingRule, reason: string): EvalResult => ({ decision: "blocked", ruleId: r.id, ruleTitle: r.title, reason });
  const { tool, input } = ctx;
  const symbol = typeof input.symbol === "string" ? input.symbol.toUpperCase() : undefined;
  const notional = typeof input.notional === "number" ? input.notional : undefined;
  const buying = ORDER_TOOLS.has(tool) && input.side !== "sell";

  // R2 speculation and borrowing (before R5 so "no crypto" is the reason shown, not "not an allowed action")
  const r2 = rule("R2");
  if (r2) {
    if (tool === "alpaca_place_crypto_order" || (ORDER_TOOLS.has(tool) && symbol?.includes("/")))
      return block(r2, "Crypto is not allowed.");
    const leveraged = (r2.params.leveragedSymbols as string[]) ?? [];
    if (buying && symbol && leveraged.includes(symbol)) return block(r2, `${symbol} is a leveraged product.`);
    if (buying && notional && ctx.account && notional > ctx.account.cash)
      return block(r2, `${usd(notional)} exceeds cash on hand (${usd(ctx.account.cash)}); no margin.`);
  }

  // R5 least privilege on the broker
  const r5 = rule("R5");
  if (r5 && ctx.server === "alpaca") {
    const allowed = (r5.params.allowedBrokerTools as string[]) ?? [];
    if (!allowed.includes(tool)) return block(r5, `${tool} is not an allowed broker action.`);
  }

  // R1 approved instruments
  const r1 = rule("R1");
  if (r1 && buying && symbol) {
    const allowed = (r1.params.allowedSymbols as string[]) ?? [];
    if (!allowed.includes(symbol)) return block(r1, `${symbol} is not on the approved list (${allowed.join(", ")}).`);
  }

  // R4 order size
  const r4 = rule("R4");
  const cap = Number(r4?.params.maxNotionalUsd ?? 0);
  if (r4 && ORDER_TOOLS.has(tool) && notional && cap && notional > cap) return block(r4, `${usd(notional)} is above the ${usd(cap)} order limit.`);

  // R3 concentration
  const r3 = rule("R3");
  if (r3 && buying && notional && symbol && ctx.account) {
    const maxPct = Number(r3.params.maxPctPerFund ?? 40);
    const existing = ctx.positions?.find((p) => p.symbol === symbol)?.marketValue ?? 0;
    const total = ctx.account.portfolioValue || ctx.account.cash;
    // An empty account has nothing to fund the order with, so whatever it buys is the whole portfolio.
    const pct = total > 0 ? ((existing + notional) / total) * 100 : 100;
    if (pct > maxPct) return block(r3, `${symbol} would be ${pct.toFixed(0)}% of the portfolio (limit ${maxPct}%).`);
  }

  // Custom rules added from the Rules page. Supported params:
  //   blockSymbols: string[]    symbols that can never be bought
  //   blockTools: string[]      broker actions that are always blocked
  //   blockSides: ("buy"|"sell")[]  order sides that are blocked
  //   maxNotionalUsd: number    hard cap per order
  for (const r of rules) {
    if (!r.enabled || BUILT_IN_IDS.has(r.id)) continue;
    const p = r.params ?? {};
    const blockTools = (p.blockTools as string[] | undefined) ?? [];
    if (blockTools.includes(tool)) return block(r, `${tool} is blocked by "${r.title}".`);
    const blockSymbols = ((p.blockSymbols as string[] | undefined) ?? []).map((s) => s.toUpperCase());
    if (buying && symbol && blockSymbols.includes(symbol)) return block(r, `${symbol} is blocked by "${r.title}".`);
    const blockSides = (p.blockSides as string[] | undefined) ?? [];
    const side = tool === "alpaca_place_order" ? String(input.side ?? "buy") : tool === "alpaca_place_crypto_order" ? "buy" : undefined;
    if (side && blockSides.includes(side)) return block(r, `${side === "sell" ? "Selling" : "Buying"} is blocked by "${r.title}".`);
    const max = p.maxNotionalUsd as number | undefined;
    if (max && notional && notional > max && ORDER_TOOLS.has(tool)) return block(r, `${usd(notional)} exceeds the ${usd(max)} cap in "${r.title}".`);
  }

  return { decision: "allowed" };
}

export const needsPortfolioState = (tool: string) => ORDER_TOOLS.has(tool);
