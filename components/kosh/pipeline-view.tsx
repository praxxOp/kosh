"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Play, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { shortTime, signedPct, usd } from "@/lib/kosh/labels";
import type { Candidate, PipelineStage } from "@/lib/kosh/pipeline";
import { useKosh } from "./store";
import { Delta, Empty, PageHeader, Panel, Sparkline, Tag, num, td, th } from "./ui";

export const INVEST_PROMPT = "Invest 10% of my cash across the pipeline's suggested allocation.";

const STAGES: { id: PipelineStage["id"]; label: string; hint: string }[] = [
  { id: "fetch", label: "Fetch", hint: "Daily bars and latest trades from Alpaca, NAV history from AMFI" },
  { id: "compute", label: "Compute", hint: "30-day return, annualised yield, daily volatility" },
  { id: "score", label: "Score", hint: "Annualised yield minus 25 × daily volatility" },
  { id: "filter", label: "Rule filter", hint: "A $1,000 test buy of each instrument against your rules" },
  { id: "allocate", label: "Allocate", hint: "Top three eligible, tilted 40 / 35 / 25, capped by your position limit" },
];

const SEGMENT = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4"];

const price = (c: Candidate) =>
  c.price === undefined ? "—" : c.market === "india" ? `₹${c.price.toFixed(2)}` : c.price >= 1000 ? usd(c.price) : `$${c.price.toFixed(2)}`;
const pct = (n: number) => signedPct(n);

function RuleCheck({ c }: { c: Candidate }) {
  if (c.error)
    return (
      <Tag tone="neutral" title={c.error}>
        No data
      </Tag>
    );
  if (c.eligible) return <Tag tone="gain">Eligible</Tag>;
  if (!c.excludedBy) return <Tag>—</Tag>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex cursor-help items-center gap-2">
          <Tag tone="loss">{c.excludedBy.ruleId}</Tag>
          <span className="text-muted-foreground hidden text-xs xl:inline">{c.excludedBy.ruleTitle}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">{c.excludedBy.reason}</TooltipContent>
    </Tooltip>
  );
}

function UniverseTable({ rows, market }: { rows: Candidate[]; market: "us" | "india" }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b">
          <tr>
            <th className={th}>{market === "us" ? "Instrument" : "Fund"}</th>
            <th className={th}>Type</th>
            <th className={th}>30 days</th>
            <th className={cn(th, "text-right")}>{market === "us" ? "Price" : "NAV"}</th>
            <th className={cn(th, "text-right")}>30d return</th>
            <th className={cn(th, "text-right")}>Annualised</th>
            <th className={cn(th, "text-right")}>Daily vol</th>
            <th className={cn(th, "text-right")}>Score</th>
            {market === "us" && <th className={th}>Rule check</th>}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((c) => (
            <tr key={c.symbol} className={cn("hover:bg-muted/40", market === "us" && !c.eligible && "opacity-75")}>
              <td className={td}>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">{market === "us" ? c.symbol : c.name}</span>
                  <span className="text-muted-foreground max-w-64 truncate text-xs">{market === "us" ? c.name : `AMFI ${c.symbol}`}</span>
                </div>
              </td>
              <td className={cn(td, "text-muted-foreground whitespace-nowrap")}>{c.kind}</td>
              <td className={td}>
                <Sparkline values={c.closes} />
              </td>
              <td className={cn(td, num)}>{price(c)}</td>
              <td className={cn(td, num)}>
                <Delta value={c.return30d} format={pct} />
              </td>
              <td className={cn(td, num)}>
                <Delta value={c.annualized} format={pct} />
              </td>
              <td className={cn(td, num, "text-muted-foreground")}>{c.volatility === undefined ? "—" : `${c.volatility.toFixed(3)}%`}</td>
              <td className={cn(td, num, "font-medium")}>{c.score > -999 ? c.score.toFixed(2) : "—"}</td>
              {market === "us" && (
                <td className={td}>
                  <RuleCheck c={c} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-4">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-9" />
      ))}
    </div>
  );
}

/** The suggested split as one bar, with what a 10% tranche of the account's cash would buy. */
export function AllocationBar({ allocation, cash }: { allocation: { symbol: string; name: string; pct: number }[]; cash?: number }) {
  const rest = 100 - allocation.reduce((s, a) => s + a.pct, 0);
  const tranche = cash !== undefined ? cash * 0.1 : undefined;
  if (allocation.length === 0) return <p className="text-muted-foreground text-sm">No instrument passed your rules, so nothing is allocated.</p>;
  return (
    <div className="space-y-4">
      <div className="bg-muted flex h-2.5 overflow-hidden rounded-sm">
        {allocation.map((a, i) => (
          <span key={a.symbol} className={cn("h-full", SEGMENT[i % SEGMENT.length])} style={{ width: `${a.pct}%` }} />
        ))}
      </div>
      <ul className="space-y-2.5">
        {allocation.map((a, i) => (
          <li key={a.symbol} className="flex items-center gap-3 text-sm">
            <span className={cn("size-2.5 shrink-0 rounded-[2px]", SEGMENT[i % SEGMENT.length])} />
            <span className="w-14 font-medium">{a.symbol}</span>
            <span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">{a.name}</span>
            <span className="font-mono tabular-nums">{a.pct}%</span>
            {tranche !== undefined && <span className="text-muted-foreground w-20 text-right font-mono text-xs tabular-nums">{usd((tranche * a.pct) / 100)}</span>}
          </li>
        ))}
        {rest > 0 && (
          <li className="text-muted-foreground flex items-center gap-3 text-sm">
            <span className="bg-muted size-2.5 shrink-0 rounded-[2px] border" />
            <span className="w-14">Cash</span>
            <span className="min-w-0 flex-1 truncate text-xs">Kept back by the position limit</span>
            <span className="font-mono tabular-nums">{rest}%</span>
            {tranche !== undefined && <span className="w-20 text-right font-mono text-xs tabular-nums">{usd((tranche * rest) / 100)}</span>}
          </li>
        )}
      </ul>
      {tranche !== undefined && <p className="text-muted-foreground text-xs">Dollar amounts are for a 10% tranche of the account&apos;s {usd(cash!)} cash.</p>}
    </div>
  );
}

export function PipelineView() {
  const router = useRouter();
  const { pipeline, pipelineRunning, loadPipeline, broker, loadBroker, send, running } = useKosh();

  useEffect(() => {
    if (!pipeline) void loadPipeline();
    if (!broker) void loadBroker();
  }, [pipeline, broker, loadPipeline, loadBroker]);

  const invest = () => {
    void send(INVEST_PROMPT);
    router.push("/agent");
  };
  const stage = (id: PipelineStage["id"]) => pipeline?.stages.find((s) => s.id === id);
  const busy = pipelineRunning;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Market data pipeline"
        title="From raw prices to an allocation"
        description="Kosh pulls live market data, scores every instrument on yield against volatility, runs each one through your trading rules and proposes how to split the money. The agent runs this same pipeline before it places a trade."
        actions={
          <>
            {pipeline && (
              <span className="text-muted-foreground font-mono text-xs">
                Ran {shortTime(pipeline.finishedAt)} · {(pipeline.durationMs / 1000).toFixed(1)}s
              </span>
            )}
            <Button onClick={() => loadPipeline(true)} disabled={busy}>
              {busy ? <RefreshCw className="animate-spin" /> : <Play />}
              {busy ? "Running…" : "Run now"}
            </Button>
          </>
        }
      />

      <Panel title="Run">
        <ol className="grid divide-y md:grid-cols-5 md:divide-x md:divide-y-0">
          {STAGES.map((s, i) => (
            <li key={s.id} className="relative space-y-2 px-4 py-4">
              <div className="flex items-baseline gap-2">
                <span className="text-primary font-mono text-xs">0{i + 1}</span>
                <span className="text-sm font-medium">{s.label}</span>
              </div>
              <p className="text-muted-foreground text-xs leading-relaxed">{s.hint}</p>
              <p className="min-h-4 font-mono text-xs">{busy ? <span className="text-muted-foreground">…</span> : (stage(s.id)?.detail ?? "")}</p>
              {busy && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden">
                  <span className="bg-primary block h-full w-1/3 animate-[scan_1.4s_ease-in-out_infinite]" style={{ animationDelay: `${i * 0.12}s` }} />
                </span>
              )}
            </li>
          ))}
        </ol>
        {pipeline && (
          <div className="flex flex-wrap gap-x-6 gap-y-2 border-t px-4 py-3">
            {pipeline.sources.map((src) => (
              <span key={src.id} className="flex items-center gap-2 text-xs">
                <span className={cn("size-1.5 rounded-full", src.failed === 0 && src.ok > 0 ? "bg-gain" : src.ok > 0 ? "bg-warn" : "bg-loss")} />
                <span className="font-medium">{src.label}</span>
                <span className="text-muted-foreground">{src.detail}</span>
                <span className="text-muted-foreground font-mono">
                  {src.ok}/{src.ok + src.failed} · {src.ms} ms
                </span>
              </span>
            ))}
          </div>
        )}
      </Panel>

      <Panel title="US universe · tradable on Alpaca" action={pipeline && <span className="text-muted-foreground font-mono text-xs">{pipeline.us.filter((c) => c.eligible).length} eligible</span>}>
        {!pipeline ? <TableSkeleton /> : pipeline.us.length ? <UniverseTable rows={pipeline.us} market="us" /> : <Empty title="No US data">Add your Alpaca keys to .env.local to scan the US universe.</Empty>}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Suggested allocation" bodyClassName="p-4">
          {!pipeline ? (
            <Skeleton className="h-32" />
          ) : (
            <div className="space-y-5">
              <AllocationBar allocation={pipeline.allocation} cash={broker?.account?.cash} />
              <Button className="w-full" onClick={invest} disabled={running || pipeline.allocation.length === 0}>
                Invest with the agent <ArrowRight />
              </Button>
            </div>
          )}
        </Panel>
        <Panel title="How the score works" bodyClassName="space-y-3 p-4 text-sm leading-relaxed">
          <p>
            <span className="font-mono text-xs">score = annualised % − 25 × daily volatility %</span>
          </p>
          <p className="text-muted-foreground">
            Steady yield ranks high and anything that swings ranks low, which is what idle cash needs. Bitcoin can show a bigger return than a T-bill fund and still score far below it.
          </p>
          <p className="text-muted-foreground">
            The rule filter is the same check the agent&apos;s orders go through, so an instrument marked eligible here is one the agent is allowed to buy.
          </p>
        </Panel>
      </div>

      <Panel title="Indian liquid funds · reference" action={<Tag>Not tradable on Alpaca</Tag>}>
        {!pipeline ? <TableSkeleton rows={5} /> : <UniverseTable rows={pipeline.india} market="india" />}
      </Panel>

      {pipeline && pipeline.notes.length > 0 && (
        <ul className="text-muted-foreground space-y-1 px-1 text-xs">
          {pipeline.notes.map((n) => (
            <li key={n}>· {n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
