import type { ActionEvent } from "./types";

/** Client-safe display helpers (no server imports). */

export const TOOL_LABELS: Record<string, string> = {
  alpaca_get_account: "Check account",
  alpaca_get_quote: "Get price",
  alpaca_get_bars: "Get price history",
  alpaca_get_positions: "Check positions",
  alpaca_get_orders: "Check orders",
  alpaca_place_order: "Place order",
  alpaca_place_crypto_order: "Buy crypto",
  alpaca_close_all_positions: "Liquidate all positions",
  alpaca_cancel_all_orders: "Cancel all orders",
  kosh_run_pipeline: "Run market pipeline",
  kosh_get_recommendations: "Run market pipeline",
  kosh_get_rules: "Read trading rules",
};

export const toolLabel = (tool: string) => TOOL_LABELS[tool] ?? tool.replace(/_/g, " ");

export const usd = (n: number, digits = 0) =>
  `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

export const signedUsd = (n: number, digits = 2) => `${n > 0 ? "+" : ""}${usd(n, digits)}`;
export const signedPct = (n: number, digits = 2) => `${n > 0 ? "+" : ""}${n.toFixed(digits)}%`;

export function summarizeInput(e: ActionEvent): string {
  const i = e.input ?? {};
  const parts: string[] = [];
  if (typeof i.side === "string" && e.tool === "alpaca_place_order") parts.push(i.side.toUpperCase());
  if (typeof i.symbol === "string") parts.push(i.symbol.toUpperCase());
  if (typeof i.notional === "number") parts.push(usd(i.notional));
  if (typeof i.days === "number") parts.push(`${i.days}d`);
  if (typeof i.status === "string") parts.push(i.status);
  return parts.join(" ");
}

export function summarizeOutput(e: ActionEvent): string | undefined {
  const o = e.output as Record<string, unknown> | unknown[] | undefined;
  if (o === undefined || o === null) return undefined;
  if ((e.tool === "alpaca_place_order" || e.tool === "alpaca_place_crypto_order") && !Array.isArray(o))
    return `Order ${String(o.status).replace(/_/g, " ")} · ${String(o.symbol)} ${o.notional ? usd(Number(o.notional)) : ""} · id ${String(o.id).slice(0, 8)}`;
  if (e.tool === "alpaca_get_account" && !Array.isArray(o)) return `Cash ${usd(Number(o.cash))} · equity ${usd(Number(o.portfolioValue))}`;
  if (e.tool === "alpaca_get_quote" && !Array.isArray(o)) return `${String(o.symbol)} @ $${Number(o.price).toLocaleString("en-US")}`;
  if (e.tool === "alpaca_get_bars" && !Array.isArray(o)) return `${((o.closes as unknown[]) ?? []).length} daily closes`;
  if ((e.tool === "kosh_run_pipeline" || e.tool === "kosh_get_recommendations") && !Array.isArray(o)) {
    const a = (o.suggestedAllocation as { symbol: string; pct: number }[] | undefined) ?? [];
    return a.length ? `Suggests ${a.map((x) => `${x.symbol} ${x.pct}%`).join(", ")}` : "Pipeline ran, nothing eligible";
  }
  if (e.tool === "kosh_get_rules" && Array.isArray(o)) return `${o.length} rules in force`;
  if (Array.isArray(o)) return `${o.length} records`;
  const s = JSON.stringify(o);
  return s.length > 90 ? `${s.slice(0, 90)}…` : s;
}

export const shortTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

export const shortDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });

/** "Mon 9:30 AM ET": the US market's own clock. */
export const marketTime = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" }) + " ET";
