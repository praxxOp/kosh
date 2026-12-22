import { describe, expect, it } from "vitest";
import type { TradingRule } from "../types";
import { DEFAULT_RULES, evaluate, type EvalContext } from "./rules";

const rules = (...extra: TradingRule[]) => [...structuredClone(DEFAULT_RULES), ...extra];
const without = (id: string) => rules().map((r) => (r.id === id ? { ...r, enabled: false } : r));

const account = { cash: 50_000, portfolioValue: 100_000 };
const buy = (symbol: string, notional: number, extra: Partial<EvalContext> = {}): EvalContext => ({
  server: "alpaca",
  tool: "alpaca_place_order",
  input: { symbol, notional, side: "buy" },
  account,
  positions: [],
  ...extra,
});
const sell = (symbol: string, notional: number): EvalContext => ({ ...buy(symbol, notional), input: { symbol, notional, side: "sell" } });
const call = (tool: string, server: EvalContext["server"] = "alpaca"): EvalContext => ({ server, tool, input: {} });
const custom = (params: Record<string, unknown>): TradingRule => ({
  id: "C1",
  title: "Mine",
  description: "",
  category: "money",
  enabled: true,
  params,
  source: "custom",
});

describe("evaluate", () => {
  it("allows a buy of an approved T-bill ETF within every limit", () => {
    expect(evaluate(rules(), buy("SGOV", 1_000))).toEqual({ decision: "allowed" });
  });

  it("allows broker reads and the pipeline", () => {
    expect(evaluate(rules(), call("alpaca_get_account")).decision).toBe("allowed");
    expect(evaluate(rules(), call("kosh_run_pipeline", "kosh")).decision).toBe("allowed");
  });

  it("skips a rule that is switched off", () => {
    expect(evaluate(without("R1"), buy("SPY", 1_000)).decision).toBe("allowed");
  });

  describe("R2 no crypto, leverage or margin", () => {
    it("blocks crypto, naming R2 rather than R5", () => {
      const r = evaluate(rules(), { ...call("alpaca_place_crypto_order"), input: { symbol: "BTC/USD", notional: 100 } });
      expect(r).toMatchObject({ decision: "blocked", ruleId: "R2", reason: "Crypto is not allowed." });
    });

    it("blocks a crypto pair sent as a stock order", () => {
      expect(evaluate(rules(), buy("BTC/USD", 100)).ruleId).toBe("R2");
    });

    it("blocks buying a leveraged ETF", () => {
      expect(evaluate(rules(), buy("TQQQ", 100))).toMatchObject({ ruleId: "R2", reason: "TQQQ is a leveraged product." });
    });

    it("blocks an order larger than the cash on hand", () => {
      const r = evaluate(rules(), buy("SGOV", 60_000, { account: { cash: 50_000, portfolioValue: 500_000 } }));
      expect(r).toMatchObject({ ruleId: "R2", reason: "$60,000 exceeds cash on hand ($50,000); no margin." });
    });
  });

  it("R5 keeps liquidate-all and cancel-all out of reach", () => {
    expect(evaluate(rules(), call("alpaca_close_all_positions")).ruleId).toBe("R5");
    expect(evaluate(rules(), call("alpaca_cancel_all_orders")).ruleId).toBe("R5");
  });

  describe("R1 approved instruments", () => {
    it("blocks buying anything off the list", () => {
      expect(evaluate(rules(), buy("SPY", 1_000))).toMatchObject({ decision: "blocked", ruleId: "R1" });
    });

    it("always allows selling", () => {
      expect(evaluate(rules(), sell("SPY", 1_000)).decision).toBe("allowed");
    });

    it("ignores the case of the symbol", () => {
      expect(evaluate(rules(), buy("sgov", 1_000)).decision).toBe("allowed");
    });
  });

  it("R4 blocks an order above the size limit", () => {
    expect(evaluate(rules(), buy("SGOV", 12_000))).toMatchObject({ ruleId: "R4", reason: "$12,000 is above the $10,000 order limit." });
  });

  describe("R3 concentration", () => {
    it("counts what is already held", () => {
      const r = evaluate(rules(), buy("SGOV", 5_000, { positions: [{ symbol: "SGOV", marketValue: 38_000 }] }));
      expect(r).toMatchObject({ ruleId: "R3", reason: "SGOV would be 43% of the portfolio (limit 40%)." });
    });

    it("reads an empty account as 100%, not Infinity", () => {
      const r = evaluate(without("R2"), buy("SGOV", 100, { account: { cash: 0, portfolioValue: 0 } }));
      expect(r.reason).toBe("SGOV would be 100% of the portfolio (limit 40%).");
    });
  });

  describe("custom rules", () => {
    it("block a symbol whatever case it was entered in", () => {
      expect(evaluate(rules(custom({ blockSymbols: ["sgov"] })), buy("SGOV", 1_000))).toMatchObject({ decision: "blocked", ruleId: "C1" });
    });

    it("block an order side", () => {
      expect(evaluate(rules(custom({ blockSides: ["sell"] })), sell("SGOV", 1_000)).reason).toBe('Selling is blocked by "Mine".');
    });

    it("cap the order size below the built-in limit", () => {
      expect(evaluate(rules(custom({ maxNotionalUsd: 500 })), buy("SGOV", 1_000)).reason).toBe('$1,000 exceeds the $500 cap in "Mine".');
    });

    it("block a tool even with every built-in switched off", () => {
      const builtInsOff = rules(custom({ blockTools: ["alpaca_cancel_all_orders"] })).map((r) => (r.source === "board" ? { ...r, enabled: false } : r));
      expect(evaluate(builtInsOff, call("alpaca_cancel_all_orders")).ruleId).toBe("C1");
    });

    it("are skipped when switched off", () => {
      expect(evaluate(rules({ ...custom({ blockSymbols: ["SGOV"] }), enabled: false }), buy("SGOV", 1_000)).decision).toBe("allowed");
    });
  });
});
