"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertCircleIcon, BriefcaseIcon, ReceiptTextIcon, RefreshCwIcon, SearchIcon } from "lucide-react";
import { useShallow } from "zustand/react/shallow";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { shortDateTime, signedPct, signedUsd, usd } from "@/lib/kosh/labels";
import type { BrokerSnapshot, Order, Position } from "@/lib/kosh/types";
import { useKosh } from "./store";
import { Delta, EmptyState, KpiCard, PageHeader, SymbolAvatar, cardTable, tableContent } from "./ui";

/** Closed without a fill. */
const ENDED = new Set(["canceled", "expired", "rejected"]);

/** Still working at the broker: neither filled nor ended. */
export const isOpenOrder = (o: Order) => o.status !== "filled" && !ENDED.has(o.status);

export function OrderStatus({ status }: { status: string }) {
  const label = status.replace(/_/g, " ");
  if (status === "filled") return <Badge variant="success">{label}</Badge>;
  if (ENDED.has(status)) return <Badge variant="outline">{label}</Badge>;
  return <Badge variant="warning">{label}</Badge>;
}

export const orderAmount = (o: Order) => (o.notional ? usd(Number(o.notional)) : o.qty ? `${Number(o.qty)} units` : "—");

export function BrokerError({ broker }: { broker?: BrokerSnapshot }) {
  if (!broker?.error) return null;
  return (
    <Alert variant="destructive">
      <AlertCircleIcon />
      <AlertTitle>Alpaca is not reachable</AlertTitle>
      <AlertDescription>{broker.error}</AlertDescription>
    </Alert>
  );
}

/** Unrealised P/L across the positions, and as a share of what they cost. */
export function PnlCard({ positions }: { positions: Position[] }) {
  const pl = positions.reduce((s, p) => s + p.unrealizedPl, 0);
  const cost = positions.reduce((s, p) => s + p.marketValue - p.unrealizedPl, 0);
  return (
    <KpiCard
      title="Unrealised P/L"
      value={signedUsd(pl)}
      tone={pl > 0 ? "gain" : pl < 0 ? "loss" : undefined}
      badge={cost ? <Badge variant={pl >= 0 ? "success" : "destructive"}>{signedPct((pl / cost) * 100)}</Badge> : undefined}
      sub={`${positions.length} ${positions.length === 1 ? "position" : "positions"}`}
    />
  );
}

export function PositionsTable({ positions, total, compact }: { positions: Position[]; total: number; compact?: boolean }) {
  if (positions.length === 0)
    return (
      <EmptyState icon={BriefcaseIcon} title="No positions yet">
        Ask the agent to invest, or run the pipeline and hand its allocation over.
      </EmptyState>
    );
  return (
    <Table className={cn(compact ? "min-w-[480px]" : "min-w-[760px]", cardTable)}>
      <TableHeader>
        <TableRow>
          <TableHead>Symbol</TableHead>
          {!compact && <TableHead className="text-end">Qty</TableHead>}
          {!compact && <TableHead className="text-end">Avg entry</TableHead>}
          {!compact && <TableHead className="text-end">Price</TableHead>}
          <TableHead className="text-end">Value</TableHead>
          <TableHead className="text-end">P/L</TableHead>
          <TableHead className="w-40">Weight</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {positions.map((p) => {
          const weight = total ? (p.marketValue / total) * 100 : 0;
          return (
            <TableRow key={p.symbol}>
              <TableCell>
                <div className="flex items-center gap-3">
                  <SymbolAvatar symbol={p.symbol} />
                  <span className="font-medium">{p.symbol}</span>
                </div>
              </TableCell>
              {!compact && <TableCell className="text-end tabular-nums">{p.qty.toLocaleString("en-US", { maximumFractionDigits: 4 })}</TableCell>}
              {!compact && <TableCell className="text-muted-foreground text-end tabular-nums">{usd(p.avgEntryPrice, 2)}</TableCell>}
              {!compact && <TableCell className="text-end tabular-nums">{usd(p.currentPrice, 2)}</TableCell>}
              <TableCell className="text-end font-medium tabular-nums">{usd(p.marketValue, 2)}</TableCell>
              <TableCell className="text-end">
                <Delta value={p.unrealizedPl} format={(n) => signedUsd(n)} />
                {!compact && (
                  <span className="ms-2 text-xs">
                    <Delta value={p.unrealizedPlPct} format={(n) => signedPct(n)} />
                  </span>
                )}
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-2">
                  <Progress value={Math.min(100, weight)} className="h-1.5" />
                  <span className="text-muted-foreground w-12 text-end text-xs tabular-nums">{weight.toFixed(1)}%</span>
                </div>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

export function OrdersTable({ orders, compact }: { orders: Order[]; compact?: boolean }) {
  if (orders.length === 0)
    return (
      <EmptyState icon={ReceiptTextIcon} title="No orders">
        Orders the agent places on Alpaca appear here.
      </EmptyState>
    );
  return (
    <Table className={cn(compact ? "min-w-[520px]" : "min-w-[760px]", cardTable)}>
      <TableHeader>
        <TableRow>
          <TableHead>Order</TableHead>
          <TableHead>Submitted</TableHead>
          <TableHead>Side</TableHead>
          <TableHead className="text-end">Amount</TableHead>
          {!compact && <TableHead className="text-end">Filled at</TableHead>}
          <TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {orders.map((o) => (
          <TableRow key={o.id}>
            <TableCell>
              <div className="flex items-center gap-3">
                <SymbolAvatar symbol={o.symbol} />
                <span className="font-medium">{o.symbol}</span>
              </div>
            </TableCell>
            <TableCell className="text-muted-foreground whitespace-nowrap">{shortDateTime(o.submittedAt)}</TableCell>
            <TableCell>
              <Badge variant="outline" className={cn("uppercase", o.side === "sell" ? "text-red-600" : "text-emerald-600")}>
                {o.side}
              </Badge>
            </TableCell>
            <TableCell className="text-end font-medium tabular-nums">{orderAmount(o)}</TableCell>
            {!compact && <TableCell className="text-muted-foreground text-end tabular-nums">{o.filledAvgPrice ? usd(Number(o.filledAvgPrice), 2) : "—"}</TableCell>}
            <TableCell>
              <OrderStatus status={o.status} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

const FILTERS = ["all", "open", "filled", "canceled"] as const;

export function PortfolioView() {
  const { broker, loadBroker } = useKosh(useShallow((s) => ({ broker: s.broker, loadBroker: s.loadBroker })));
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
  const orders = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (broker?.orders ?? [])
      .filter((o) => filter === "all" || (filter === "open" ? isOpenOrder(o) : filter === "filled" ? o.status === "filled" : ENDED.has(o.status)))
      .filter((o) => !needle || `${o.symbol} ${o.side} ${o.status}`.toLowerCase().includes(needle));
  }, [broker, filter, q]);

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Portfolio"
        description="The Alpaca account the agent trades: cash, positions at market, and every order it has sent."
        actions={
          <Button variant="outline" onClick={refresh} disabled={refreshing}>
            <RefreshCwIcon className={cn(refreshing && "animate-spin")} /> Refresh
          </Button>
        }
      />

      <BrokerError broker={broker} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6 xl:grid-cols-4">
        {!broker ? (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)
        ) : (
          <>
            <KpiCard
              title="Equity"
              value={a ? usd(a.portfolioValue, 2) : "—"}
              badge={<Badge variant={broker.paper === false ? "warning" : "info"}>{broker.paper === false ? "Live" : "Paper"}</Badge>}
              sub="Cash plus positions at market"
            />
            <KpiCard
              title="Cash"
              value={a ? usd(a.cash, 2) : "—"}
              badge={a && a.portfolioValue ? <Badge variant="outline">{((a.cash / a.portfolioValue) * 100).toFixed(0)}% of equity</Badge> : undefined}
              sub="What the agent sizes orders from"
            />
            <PnlCard positions={positions} />
            <KpiCard
              title="Buying power"
              value={a ? usd(a.buyingPower) : "—"}
              badge={a ? <Badge variant="outline">{a.multiplier}x margin</Badge> : undefined}
              sub="Margin is offered; your rules can forbid it"
            />
          </>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Positions</CardTitle>
          <CardDescription>Marked to the latest price</CardDescription>
        </CardHeader>
        <CardContent className={tableContent}>{broker ? <PositionsTable positions={positions} total={a?.portfolioValue ?? 0} /> : <Skeleton className="m-4 h-24" />}</CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Orders</CardTitle>
          <CardDescription>The most recent orders on the account</CardDescription>
          <CardAction className="flex items-center gap-2">
            <Tabs value={filter} onValueChange={(v) => setFilter(v as (typeof FILTERS)[number])}>
              <TabsList>
                {FILTERS.map((f) => (
                  <TabsTrigger key={f} value={f} className="capitalize">
                    {f}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <div className="relative hidden sm:block">
              <SearchIcon className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search orders" className="h-8 w-44 ps-8" />
            </div>
          </CardAction>
        </CardHeader>
        <CardContent className={tableContent}>{broker ? <OrdersTable orders={orders} /> : <Skeleton className="m-4 h-24" />}</CardContent>
      </Card>
      <p className="text-muted-foreground text-xs">US stock and ETF market orders sent outside market hours are accepted and queued for the next open. Crypto fills around the clock.</p>
    </div>
  );
}
