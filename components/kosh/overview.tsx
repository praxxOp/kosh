"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUp, Play, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { shortTime, signedPct, signedUsd, usd } from "@/lib/kosh/labels";
import { useKosh } from "./store";
import { AllocationBar } from "./pipeline-view";
import { OrdersTable, PositionsTable } from "./portfolio-view";
import { STARTERS } from "./agent-view";
import { Delta, Empty, PageHeader, Panel, Sparkline, Stat, Tag, num, td, th } from "./ui";

/** "Mon 19:00" in the viewer's own time zone. */
const dayTime = (iso: string) => new Date(iso).toLocaleString("en-IN", { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false });

function AskBox() {
  const router = useRouter();
  const { send, running } = useKosh();
  const [value, setValue] = useState("");
  const go = (text: string) => {
    if (!text.trim() || running) return;
    void send(text.trim());
    router.push("/agent");
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      go(value);
    }
  };
  return (
    <div className="space-y-3 p-4">
      <div className="bg-background focus-within:border-primary/60 flex items-end gap-2 rounded-md border p-2 transition-colors">
        <textarea
          rows={2}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Ask Kosh to scan, trade or explain…"
          className="placeholder:text-muted-foreground min-w-0 flex-1 resize-none bg-transparent px-1 text-sm outline-none"
        />
        <Button size="icon-sm" aria-label="Send" onClick={() => go(value)} disabled={!value.trim() || running}>
          <ArrowUp />
        </Button>
      </div>
      <ul className="space-y-1">
        {STARTERS.slice(0, 4).map((s) => (
          <li key={s.title}>
            <button
              type="button"
              disabled={running}
              onClick={() => go(s.prompt)}
              className="text-muted-foreground hover:text-foreground hover:bg-muted/60 flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm transition-colors disabled:opacity-50">
              <ArrowRight className="text-primary size-3.5 shrink-0" />
              <span className="truncate">{s.prompt}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Overview() {
  const { broker, loadBroker, pipeline, pipelineRunning, loadPipeline, rules, loadRules } = useKosh();

  useEffect(() => {
    void loadBroker();
    if (!pipeline) void loadPipeline();
    void loadRules();
  }, []);

  const a = broker?.account;
  const positions = broker?.positions ?? [];
  const pl = positions.reduce((s, p) => s + p.unrealizedPl, 0);
  const cost = positions.reduce((s, p) => s + p.marketValue - p.unrealizedPl, 0);
  const open = (broker?.orders ?? []).filter((o) => !["filled", "canceled", "expired", "rejected"].includes(o.status)).length;
  const top = pipeline?.us.slice(0, 5) ?? [];
  const enabled = rules.filter((r) => r.enabled);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Overview"
        title="Your trading desk"
        description="A live market-data pipeline picks what to buy, an AI agent places the orders on Alpaca, and your rules decide what it is allowed to do."
        actions={
          <>
            <Button variant="outline" onClick={() => loadPipeline(true)} disabled={pipelineRunning}>
              {pipelineRunning ? <RefreshCw className="animate-spin" /> : <Play />}
              Run pipeline
            </Button>
            <Button asChild>
              <Link href="/agent">
                Open agent <ArrowRight />
              </Link>
            </Button>
          </>
        }
      />

      {broker?.error && <div className="border-loss/30 bg-loss/10 text-loss rounded-md border px-4 py-3 text-sm">{broker.error}</div>}

      <Panel>
        <div className="grid grid-cols-2 divide-x divide-y md:grid-cols-4 md:divide-y-0">
          <Stat label="Equity" value={a ? usd(a.portfolioValue, 2) : "—"} sub={broker?.paper === false ? "Alpaca live" : "Alpaca paper account"} />
          <Stat label="Cash" value={a ? usd(a.cash, 2) : "—"} sub={a && a.portfolioValue ? `${((a.cash / a.portfolioValue) * 100).toFixed(0)}% of equity uninvested` : undefined} />
          <Stat
            label="Unrealised P/L"
            value={signedUsd(pl)}
            tone={pl > 0 ? "gain" : pl < 0 ? "loss" : undefined}
            sub={cost ? `${signedPct((pl / cost) * 100)} on ${positions.length} positions` : `${positions.length} positions`}
          />
          <Stat
            label="US market"
            value={broker?.clock ? (broker.clock.isOpen ? "Open" : "Closed") : "—"}
            sub={broker?.clock ? `${broker.clock.isOpen ? "Closes" : "Opens"} ${dayTime(broker.clock.isOpen ? broker.clock.nextClose : broker.clock.nextOpen)} · ${open} open orders` : `${open} open orders`}
          />
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Panel
          title="Pipeline · top of the scan"
          action={
            <Link href="/pipeline" className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs">
              {pipeline ? `Ran ${shortTime(pipeline.finishedAt)}` : "Pipeline"} <ArrowRight className="size-3" />
            </Link>
          }>
          {!pipeline ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-9" />
              ))}
            </div>
          ) : top.length === 0 ? (
            <Empty title="No market data">Add your Alpaca keys to .env.local and run the pipeline.</Empty>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b">
                    <tr>
                      <th className={th}>Instrument</th>
                      <th className={th}>30 days</th>
                      <th className={cn(th, "text-right")}>Annualised</th>
                      <th className={cn(th, "text-right")}>Score</th>
                      <th className={th}>Rules</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {top.map((c) => (
                      <tr key={c.symbol} className="hover:bg-muted/40">
                        <td className={td}>
                          <span className="font-medium">{c.symbol}</span>
                          <span className="text-muted-foreground ml-2 text-xs">{c.kind}</span>
                        </td>
                        <td className={td}>
                          <Sparkline values={c.closes} width={88} height={24} />
                        </td>
                        <td className={cn(td, num)}>
                          <Delta value={c.annualized} format={(n) => signedPct(n)} />
                        </td>
                        <td className={cn(td, num)}>{c.score > -999 ? c.score.toFixed(2) : "—"}</td>
                        <td className={td}>{c.eligible ? <Tag tone="gain">Eligible</Tag> : c.excludedBy ? <Tag tone="loss" title={c.excludedBy.reason}>{c.excludedBy.ruleId}</Tag> : <Tag>No data</Tag>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="border-t p-4">
                <p className="eyebrow mb-3">Suggested allocation</p>
                <AllocationBar allocation={pipeline.allocation} cash={a?.cash} />
              </div>
            </>
          )}
        </Panel>

        <div className="space-y-6">
          <Panel title="Ask the agent">
            <AskBox />
          </Panel>
          <Panel
            title="Rules in force"
            action={
              <Link href="/rules" className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs">
                Edit <ArrowRight className="size-3" />
              </Link>
            }>
            {enabled.length ? (
              <ul className="divide-y">
                {enabled.map((r) => (
                  <li key={r.id} className="flex items-baseline gap-3 px-4 py-2.5 text-sm">
                    <span className="text-primary w-9 shrink-0 font-mono text-xs">{r.id}</span>
                    <span className="truncate">{r.title}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty title={rules.length ? "Every rule is off" : "Loading rules…"} />
            )}
          </Panel>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel
          title="Positions"
          action={
            <Link href="/portfolio" className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs">
              Portfolio <ArrowRight className="size-3" />
            </Link>
          }>
          {broker ? <PositionsTable positions={positions} total={a?.portfolioValue ?? 0} compact /> : <Skeleton className="m-4 h-24" />}
        </Panel>
        <Panel title="Recent orders">{broker ? <OrdersTable orders={(broker.orders ?? []).slice(0, 6)} compact /> : <Skeleton className="m-4 h-24" />}</Panel>
      </div>
    </div>
  );
}
