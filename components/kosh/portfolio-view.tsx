"use client";

import { useEffect, useMemo, useState } from "react";
import { RefreshCw, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { shortDateTime, signedPct, signedUsd, usd } from "@/lib/kosh/labels";
import { useKosh, type Order, type Position } from "./store";
import { Delta, Empty, PageHeader, Panel, Stat, Tag, num, td, th, type TagTone } from "./ui";

const OPEN = new Set(["new", "accepted", "pending_new", "partially_filled", "accepted_for_bidding", "held"]);
const CLOSED = new Set(["canceled", "expired", "rejected"]);

export function orderTone(status: string): TagTone {
  if (status === "filled") return "gain";
  if (CLOSED.has(status)) return "neutral";
  return "warn";
}

export const orderAmount = (o: Order) => (o.notional ? usd(Number(o.notional)) : o.qty ? `${Number(o.qty)} units` : "—");

export function PositionsTable({ positions, total, compact }: { positions: Position[]; total: number; compact?: boolean }) {
  if (positions.length === 0) return <Empty title="No positions yet">Ask the agent to invest, or run the pipeline and hand its allocation over.</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b">
          <tr>
            <th className={th}>Symbol</th>
            {!compact && <th className={cn(th, "text-right")}>Qty</th>}
            {!compact && <th className={cn(th, "text-right")}>Avg entry</th>}
            {!compact && <th className={cn(th, "text-right")}>Price</th>}
            <th className={cn(th, "text-right")}>Value</th>
            <th className={cn(th, "text-right")}>P/L</th>
            <th className={th}>Weight</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {positions.map((p) => {
            const weight = total ? (p.marketValue / total) * 100 : 0;
            return (
              <tr key={p.symbol} className="hover:bg-muted/40">
                <td className={cn(td, "font-medium")}>{p.symbol}</td>
                {!compact && <td className={cn(td, num)}>{p.qty.toLocaleString("en-US", { maximumFractionDigits: 4 })}</td>}
                {!compact && <td className={cn(td, num, "text-muted-foreground")}>{usd(p.avgEntryPrice, 2)}</td>}
                {!compact && <td className={cn(td, num)}>{usd(p.currentPrice, 2)}</td>}
                <td className={cn(td, num)}>{usd(p.marketValue, 2)}</td>
                <td className={cn(td, num)}>
                  <Delta value={p.unrealizedPl} format={(n) => signedUsd(n)} />
                  {!compact && (
                    <span className="ml-2 text-xs">
                      <Delta value={p.unrealizedPlPct} format={(n) => signedPct(n)} />
                    </span>
                  )}
                </td>
                <td className={td}>
                  <div className="flex items-center gap-2">
                    <span className="bg-muted h-1.5 w-16 overflow-hidden rounded-sm">
                      <span className="bg-primary block h-full" style={{ width: `${Math.min(100, weight)}%` }} />
                    </span>
                    <span className="text-muted-foreground font-mono text-xs tabular-nums">{weight.toFixed(1)}%</span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function OrdersTable({ orders, compact }: { orders: Order[]; compact?: boolean }) {
  if (orders.length === 0) return <Empty title="No orders">Orders the agent places on Alpaca appear here.</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b">
          <tr>
            <th className={th}>Submitted</th>
            <th className={th}>Symbol</th>
            <th className={th}>Side</th>
            <th className={cn(th, "text-right")}>Amount</th>
            {!compact && <th className={cn(th, "text-right")}>Filled at</th>}
            <th className={th}>Status</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {orders.map((o) => (
            <tr key={o.id} className="hover:bg-muted/40">
              <td className={cn(td, "text-muted-foreground font-mono text-xs whitespace-nowrap")}>{shortDateTime(o.submittedAt)}</td>
              <td className={cn(td, "font-medium")}>{o.symbol}</td>
              <td className={cn(td, o.side === "sell" ? "text-loss" : "text-gain", "font-mono text-xs uppercase")}>{o.side}</td>
              <td className={cn(td, num)}>{orderAmount(o)}</td>
              {!compact && <td className={cn(td, num, "text-muted-foreground")}>{o.filledAvgPrice ? usd(Number(o.filledAvgPrice), 2) : "—"}</td>}
              <td className={td}>
                <Tag tone={orderTone(o.status)}>{o.status.replace(/_/g, " ")}</Tag>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const FILTERS = ["all", "open", "filled", "canceled"] as const;

export function PortfolioView() {
  const { broker, loadBroker } = useKosh();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [q, setQ] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    void loadBroker();
    const t = setInterval(loadBroker, 10_000);
    return () => clearInterval(t);
  }, [loadBroker]);

  const refresh = async () => {
    setRefreshing(true);
    await loadBroker();
    setRefreshing(false);
  };

  const a = broker?.account;
  const positions = broker?.positions ?? [];
  const pl = positions.reduce((s, p) => s + p.unrealizedPl, 0);
  const orders = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (broker?.orders ?? [])
      .filter((o) => (filter === "all" ? true : filter === "open" ? OPEN.has(o.status) : filter === "filled" ? o.status === "filled" : CLOSED.has(o.status)))
      .filter((o) => !needle || `${o.symbol} ${o.side} ${o.status}`.toLowerCase().includes(needle));
  }, [broker, filter, q]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={broker?.paper === false ? "Alpaca · live account" : "Alpaca · paper account"}
        title="Portfolio"
        description="Live view of the brokerage account the agent trades: cash, positions at market, and every order it has sent."
        actions={
          <Button variant="outline" onClick={refresh} disabled={refreshing}>
            <RefreshCw className={cn(refreshing && "animate-spin")} /> Refresh
          </Button>
        }
      />

      {broker?.error && <div className="border-loss/30 bg-loss/10 text-loss rounded-md border px-4 py-3 text-sm">{broker.error}</div>}

      <Panel>
        {!broker ? (
          <div className="grid gap-4 p-4 md:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 divide-x divide-y md:grid-cols-4 md:divide-y-0">
            <Stat label="Equity" value={a ? usd(a.portfolioValue, 2) : "—"} sub="Cash plus positions at market" />
            <Stat label="Cash" value={a ? usd(a.cash, 2) : "—"} sub="What the agent sizes orders from" />
            <Stat label="Unrealised P/L" value={signedUsd(pl)} tone={pl > 0 ? "gain" : pl < 0 ? "loss" : undefined} sub={`${positions.length} positions`} />
            <Stat label="Buying power" value={a ? usd(a.buyingPower) : "—"} sub={a ? `${a.multiplier}x margin offered; your rules can forbid it` : undefined} />
          </div>
        )}
      </Panel>

      <Panel title="Positions">{broker ? <PositionsTable positions={positions} total={a?.portfolioValue ?? 0} /> : <Skeleton className="m-4 h-24" />}</Panel>

      <Panel
        title="Orders"
        action={
          <div className="flex items-center gap-2">
            <div className="flex rounded-md border p-0.5">
              {FILTERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={cn("rounded-sm px-2.5 py-1 text-xs capitalize transition-colors", filter === f ? "bg-muted text-foreground font-medium" : "text-muted-foreground hover:text-foreground")}>
                  {f}
                </button>
              ))}
            </div>
            <label className="relative hidden sm:block">
              <SearchIcon className="text-muted-foreground absolute top-1/2 left-2 size-3.5 -translate-y-1/2" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search"
                className="bg-background focus:border-primary/60 h-7 w-40 rounded-md border pr-2 pl-7 text-xs outline-none"
              />
            </label>
          </div>
        }>
        {broker ? <OrdersTable orders={orders} /> : <Skeleton className="m-4 h-24" />}
      </Panel>
      <p className="text-muted-foreground px-1 text-xs">US stock and ETF market orders sent outside market hours are accepted and queued for the next open. Crypto fills around the clock.</p>
    </div>
  );
}
