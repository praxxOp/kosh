"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRightIcon, ArrowUpIcon, DatabaseIcon, LoaderCircleIcon, PlayIcon, SparklesIcon } from "lucide-react";
import { useShallow } from "zustand/react/shallow";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input as PromptInput, PromptInputActions, PromptInputTextarea } from "@/components/ui/custom/prompt/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { marketTime, shortTime, signedPct, usd } from "@/lib/kosh/labels";
import { useAskAgent, useKosh } from "./store";
import { INVEST_PROMPT, STARTERS } from "./prompts";
import { AllocationChart } from "./pipeline-view";
import { BrokerError, OrdersTable, PnlCard, PositionsTable, isOpenOrder } from "./portfolio-view";
import { Delta, EmptyState, KpiCard, PageHeader, Sparkline, SymbolAvatar, TableSkeleton, cardTable, tableContent } from "./ui";

function AskCard() {
  const go = useAskAgent();
  const running = useKosh((s) => s.running);
  const [value, setValue] = useState("");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <SparklesIcon className="text-muted-foreground size-4" /> Ask the agent
        </CardTitle>
        <CardDescription>It plans, checks your rules and trades on Alpaca</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <PromptInput value={value} onValueChange={setValue} onSubmit={() => go(value)}>
          <PromptInputTextarea placeholder="Ask Kosh to scan, trade or explain…" />
          <PromptInputActions className="justify-end">
            <Button size="icon" className="size-8 rounded-full" aria-label="Send" onClick={() => go(value)} disabled={!value.trim() || running}>
              <ArrowUpIcon />
            </Button>
          </PromptInputActions>
        </PromptInput>
        <div className="space-y-1">
          {STARTERS.slice(0, 4).map((s) => (
            <button
              key={s.title}
              type="button"
              disabled={running}
              onClick={() => go(s.prompt)}
              className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm transition-colors disabled:opacity-50">
              <ArrowRightIcon className="text-muted-foreground size-3.5 shrink-0" />
              <span className="truncate">{s.prompt}</span>
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export function Overview() {
  const ask = useAskAgent();
  const { broker, loadBroker, pipeline, pipelineRunning, loadPipeline, rules, loadRules, running } = useKosh(
    useShallow((s) => ({
      broker: s.broker,
      loadBroker: s.loadBroker,
      pipeline: s.pipeline,
      pipelineRunning: s.pipelineRunning,
      loadPipeline: s.loadPipeline,
      rules: s.rules,
      loadRules: s.loadRules,
      running: s.running
    }))
  );

  useEffect(() => {
    void loadBroker();
    if (!pipeline) void loadPipeline();
    void loadRules();
  }, []);

  const a = broker?.account;
  const positions = broker?.positions ?? [];
  const open = (broker?.orders ?? []).filter(isOpenOrder).length;
  const top = pipeline?.us.slice(0, 5) ?? [];
  const enabled = rules.filter((r) => r.enabled);
  const clock = broker?.clock;

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Dashboard"
        description="A live market-data pipeline picks what to buy, an AI agent places the orders on Alpaca, and your rules decide what it may do."
        actions={
          <>
            <Button variant="outline" onClick={() => loadPipeline(true)} disabled={pipelineRunning}>
              {pipelineRunning ? <LoaderCircleIcon className="animate-spin" /> : <PlayIcon />}
              Run pipeline
            </Button>
            <Button asChild>
              <Link href="/agent">
                Open agent <ArrowRightIcon />
              </Link>
            </Button>
          </>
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
              sub="Alpaca account value"
            />
            <KpiCard
              title="Cash"
              value={a ? usd(a.cash, 2) : "—"}
              badge={a && a.portfolioValue ? <Badge variant="outline">{((a.cash / a.portfolioValue) * 100).toFixed(0)}% uninvested</Badge> : undefined}
              sub="Ready for the agent to deploy"
            />
            <PnlCard positions={positions} />
            <KpiCard
              title="US market"
              value={clock ? (clock.isOpen ? "Open" : "Closed") : "—"}
              badge={clock ? <Badge variant={clock.isOpen ? "success" : "outline"}>{clock.isOpen ? "Trading" : "After hours"}</Badge> : undefined}
              sub={clock ? `${clock.isOpen ? "Closes" : "Opens"} ${marketTime(clock.isOpen ? clock.nextClose : clock.nextOpen)} · ${open} open orders` : `${open} open orders`}
            />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Pipeline picks</CardTitle>
            <CardDescription>{pipeline ? `Top of the latest scan · ran ${shortTime(pipeline.finishedAt)}` : "Scanning the market…"}</CardDescription>
            <CardAction>
              <Button variant="outline" size="sm" asChild>
                <Link href="/pipeline">View pipeline</Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className={tableContent}>
            {!pipeline ? (
              <TableSkeleton />
            ) : top.length === 0 ? (
              <EmptyState icon={DatabaseIcon} title="No market data">
                Add your Alpaca keys to .env.local and run the pipeline.
              </EmptyState>
            ) : (
              <Table className={cn("min-w-[560px]", cardTable)}>
                <TableHeader>
                  <TableRow>
                    <TableHead>Instrument</TableHead>
                    <TableHead>30 days</TableHead>
                    <TableHead className="text-end">Annualised</TableHead>
                    <TableHead className="text-end">Score</TableHead>
                    <TableHead>Rules</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {top.map((c) => (
                    <TableRow key={c.symbol}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <SymbolAvatar symbol={c.symbol} />
                          <div className="flex min-w-0 flex-col">
                            <span className="font-medium">{c.symbol}</span>
                            <span className="text-muted-foreground truncate text-xs">{c.kind}</span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Sparkline values={c.closes} width={88} height={24} />
                      </TableCell>
                      <TableCell className="text-end">
                        <Delta value={c.annualized} format={(n) => signedPct(n)} />
                      </TableCell>
                      <TableCell className="text-end font-semibold tabular-nums">{c.score > -999 ? c.score.toFixed(2) : "—"}</TableCell>
                      <TableCell>
                        {c.eligible ? (
                          <Badge variant="success">Eligible</Badge>
                        ) : c.excludedBy ? (
                          <Badge variant="destructive" title={c.excludedBy.reason}>
                            {c.excludedBy.ruleId}
                          </Badge>
                        ) : (
                          <Badge variant="outline">No data</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Suggested allocation</CardTitle>
            <CardDescription>What a 10% tranche of cash would buy</CardDescription>
          </CardHeader>
          <CardContent>{pipeline ? <AllocationChart allocation={pipeline.allocation} cash={a?.cash} /> : <Skeleton className="h-[300px] w-full" />}</CardContent>
          <CardFooter>
            <Button
              className="w-full"
              disabled={running || !pipeline || pipeline.allocation.length === 0}
              onClick={() => ask(INVEST_PROMPT)}>
              Invest with the agent <ArrowRightIcon />
            </Button>
          </CardFooter>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Positions</CardTitle>
            <CardDescription>Held on the Alpaca account</CardDescription>
            <CardAction>
              <Button variant="outline" size="sm" asChild>
                <Link href="/portfolio">Portfolio</Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className={tableContent}>{broker ? <PositionsTable positions={positions} total={a?.portfolioValue ?? 0} compact /> : <Skeleton className="m-4 h-24" />}</CardContent>
        </Card>
        <AskCard />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Recent orders</CardTitle>
            <CardDescription>The last six orders sent to Alpaca</CardDescription>
          </CardHeader>
          <CardContent className={tableContent}>{broker ? <OrdersTable orders={(broker.orders ?? []).slice(0, 6)} compact /> : <Skeleton className="m-4 h-24" />}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Rules in force</CardTitle>
            <CardDescription>
              {enabled.length} of {rules.length} switched on
            </CardDescription>
            <CardAction>
              <Button variant="outline" size="sm" asChild>
                <Link href="/rules">Edit</Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="p-0">
            {enabled.length ? (
              <ul className="divide-y">
                {enabled.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-(--card-spacing) py-3 text-sm">
                    <Badge variant={r.source === "custom" ? "info" : "outline"}>{r.source === "custom" ? "Yours" : r.id}</Badge>
                    <span className="truncate">{r.title}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title={rules.length ? "Every rule is off" : "Loading rules…"} />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
