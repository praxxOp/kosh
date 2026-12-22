"use client";

import { useEffect, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowRightIcon,
  CalculatorIcon,
  DatabaseIcon,
  GaugeIcon,
  LoaderCircleIcon,
  PieChartIcon,
  PlayIcon,
  ShieldCheckIcon,
  type LucideIcon
} from "lucide-react";
import { CartesianGrid, Label, Line, LineChart, Pie, PieChart, XAxis, YAxis } from "recharts";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { shortTime, signedPct, usd } from "@/lib/kosh/labels";
import type { Candidate, PipelineRun, PipelineStage } from "@/lib/kosh/pipeline";
import { useAskAgent, useKosh } from "./store";
import { INVEST_PROMPT } from "./prompts";
import { Delta, EmptyState, PageHeader, Sparkline, StatusDot, SymbolAvatar, TableSkeleton, cardTable, tableContent } from "./ui";

const STAGES: { id: PipelineStage["id"]; label: string; hint: string; icon: LucideIcon }[] = [
  { id: "fetch", label: "Fetch", hint: "Daily bars and latest trades from Alpaca, NAV history from AMFI", icon: DatabaseIcon },
  { id: "compute", label: "Compute", hint: "30-day return, annualised yield, daily volatility", icon: CalculatorIcon },
  { id: "score", label: "Score", hint: "Annualised yield minus 25 × daily volatility", icon: GaugeIcon },
  { id: "filter", label: "Rule filter", hint: "A $1,000 test buy of each instrument against your rules", icon: ShieldCheckIcon },
  { id: "allocate", label: "Allocate", hint: "Top three eligible, tilted 40 / 35 / 25, capped by your position limit", icon: PieChartIcon }
];

const price = (c: Candidate) =>
  c.price === undefined ? "—" : c.market === "india" ? `₹${c.price.toFixed(2)}` : usd(c.price, c.price >= 1000 ? 0 : 2);

function RuleCheck({ c }: { c: Candidate }) {
  if (c.error) return <Badge variant="outline">No data</Badge>;
  if (c.eligible) return <Badge variant="success">Eligible</Badge>;
  if (!c.excludedBy) return <span className="text-muted-foreground">—</span>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex cursor-help items-center gap-2">
          <Badge variant="destructive">{c.excludedBy.ruleId}</Badge>
          <span className="text-muted-foreground hidden text-xs 2xl:inline">{c.excludedBy.ruleTitle}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        {c.excludedBy.ruleTitle}: {c.excludedBy.reason}
      </TooltipContent>
    </Tooltip>
  );
}

function UniverseTable({ rows, market }: { rows: Candidate[]; market: "us" | "india" }) {
  return (
    <Table className={cn("min-w-[860px]", cardTable)}>
      <TableHeader>
        <TableRow>
          <TableHead>{market === "us" ? "Instrument" : "Fund"}</TableHead>
          <TableHead>Type</TableHead>
          <TableHead>30 days</TableHead>
          <TableHead className="text-end">{market === "us" ? "Price" : "NAV"}</TableHead>
          <TableHead className="text-end">30d return</TableHead>
          <TableHead className="text-end">Annualised</TableHead>
          <TableHead className="text-end">Daily vol</TableHead>
          <TableHead className="text-end">Score</TableHead>
          {market === "us" && <TableHead>Rule check</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((c) => (
          <TableRow key={c.symbol} className={cn(market === "us" && !c.eligible && "opacity-70")}>
            <TableCell>
              <div className="flex min-w-0 items-center gap-3">
                {market === "us" && <SymbolAvatar symbol={c.symbol} />}
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">{market === "us" ? c.symbol : c.name}</span>
                  <span className="text-muted-foreground max-w-64 truncate text-xs">{market === "us" ? c.name : `AMFI ${c.symbol}`}</span>
                </div>
              </div>
            </TableCell>
            <TableCell>
              <Badge variant="outline">{c.kind}</Badge>
            </TableCell>
            <TableCell>
              <Sparkline values={c.closes} />
            </TableCell>
            <TableCell className="text-end font-medium tabular-nums">{price(c)}</TableCell>
            <TableCell className="text-end">
              <Delta value={c.return30d} format={(n) => signedPct(n)} />
            </TableCell>
            <TableCell className="text-end">
              <Delta value={c.annualized} format={(n) => signedPct(n)} />
            </TableCell>
            <TableCell className="text-muted-foreground text-end tabular-nums">{c.volatility === undefined ? "—" : `${c.volatility.toFixed(3)}%`}</TableCell>
            <TableCell className="text-end font-semibold tabular-nums">{c.score > -999 ? c.score.toFixed(2) : "—"}</TableCell>
            {market === "us" && (
              <TableCell>
                <RuleCheck c={c} />
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

// ---------- the suggested split as a donut, with what a 10% tranche of cash would buy ----------

// Every other shade of the chart preset, so neighbouring slices stay apart.
const SLICE = ["var(--chart-1)", "var(--chart-3)", "var(--chart-5)", "var(--chart-2)"];

export function AllocationChart({ allocation, cash }: { allocation: PipelineRun["allocation"]; cash?: number }) {
  const rest = 100 - allocation.reduce((s, a) => s + a.pct, 0);
  const tranche = cash !== undefined ? cash * 0.1 : undefined;
  const slices = [
    ...allocation.map((a, i) => ({ key: `a${i}`, label: a.symbol, name: a.name, pct: a.pct, fill: SLICE[i % SLICE.length] })),
    ...(rest > 0 ? [{ key: "cash", label: "Cash", name: "Kept back by the position limit", pct: rest, fill: "var(--muted)" }] : [])
  ];
  const config = Object.fromEntries(slices.map((s) => [s.key, { label: s.label, color: s.fill }])) satisfies ChartConfig;

  if (allocation.length === 0)
    return <EmptyState icon={PieChartIcon} title="Nothing allocated">No instrument passed your rules this run.</EmptyState>;

  return (
    <div className="space-y-4">
      <ChartContainer config={config} className="mx-auto aspect-square max-h-[220px]">
        <PieChart>
          <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel nameKey="key" />} />
          <Pie data={slices} dataKey="pct" nameKey="key" innerRadius={62} strokeWidth={4}>
            <Label
              content={({ viewBox }) =>
                viewBox && "cx" in viewBox && "cy" in viewBox ? (
                  <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle">
                    <tspan x={viewBox.cx} y={viewBox.cy} className="fill-foreground text-xl font-bold">
                      {tranche !== undefined ? usd(tranche) : `${allocation.length} picks`}
                    </tspan>
                    <tspan x={viewBox.cx} y={(viewBox.cy || 0) + 20} className="fill-muted-foreground text-xs">
                      {tranche !== undefined ? "10% of cash" : "eligible"}
                    </tspan>
                  </text>
                ) : null
              }
            />
          </Pie>
        </PieChart>
      </ChartContainer>
      <ul className="space-y-2.5">
        {slices.map((s) => (
          <li key={s.key} className="flex items-center gap-3 text-sm">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: s.fill }} />
            <span className="w-16 font-medium">{s.label}</span>
            <span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">{s.name}</span>
            <span className="font-medium tabular-nums">{s.pct}%</span>
            {tranche !== undefined && <span className="text-muted-foreground w-16 text-end text-xs tabular-nums">{usd((tranche * s.pct) / 100)}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- 30-day performance of the picks against the market and Bitcoin ----------

const SERIES = ["#10b981", "#0ea5e9", "#8b5cf6", "#f59e0b", "#f43f5e"];
const POINTS = 22;

type Series = { candidate: Candidate; color: string; pick: boolean };

/** The picks, then the S&P 500 and Bitcoin as benchmarks: one list, so the legend and the lines share colours. */
function chartSeries(pipeline: PipelineRun): Series[] {
  const picks = new Set(pipeline.allocation.map((a) => a.symbol));
  return [...new Set([...picks, "SPY", "BTC/USD"])]
    .map((sym) => pipeline.us.find((c) => c.symbol === sym))
    .filter((c): c is Candidate => Boolean(c && c.closes.length > 1))
    .slice(0, SERIES.length)
    .map((c, i) => ({ candidate: c, color: SERIES[i], pick: picks.has(c.symbol) }));
}

function resample(closes: number[]) {
  return Array.from({ length: POINTS }, (_, k) => closes[Math.round((k * (closes.length - 1)) / (POINTS - 1))]);
}

function PerformanceChart({ series }: { series: Series[] }) {
  const { data, config } = useMemo(() => {
    const config = Object.fromEntries(series.map((s, i) => [`s${i}`, { label: s.candidate.symbol, color: s.color }])) satisfies ChartConfig;
    const curves = series.map((s) => resample(s.candidate.closes).map((v, _, all) => ((v - all[0]) / all[0]) * 100));
    const data = Array.from({ length: POINTS }, (_, k) => Object.fromEntries([["day", k], ...curves.map((curve, i) => [`s${i}`, Number(curve[k].toFixed(2))])]));
    return { data, config };
  }, [series]);

  const ticks: Record<number, string> = { 0: "30d ago", 7: "20d", 14: "10d", [POINTS - 1]: "Today" };

  return (
    <ChartContainer config={config} className="aspect-auto h-[300px] w-full">
      <LineChart data={data} margin={{ left: 4, right: 12, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" ticks={Object.keys(ticks).map(Number)} tickFormatter={(d) => ticks[d] ?? ""} tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis tickFormatter={(v) => `${v}%`} tickLine={false} axisLine={false} width={48} />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => {
                const d = Number(payload?.[0]?.payload?.day ?? 0);
                return d === POINTS - 1 ? "Today" : `About ${Math.round(((POINTS - 1 - d) * 30) / (POINTS - 1))} days ago`;
              }}
              formatter={(value, name, item) => (
                <div className="flex w-full items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: item.color }} />
                  <span className="text-muted-foreground">{config[String(name)]?.label}</span>
                  <span className="ms-auto font-mono font-medium tabular-nums">{signedPct(Number(value))}</span>
                </div>
              )}
            />
          }
        />
        {Object.keys(config).map((key) => (
          <Line key={key} dataKey={key} type="monotone" stroke={`var(--color-${key})`} strokeWidth={2} dot={false} />
        ))}
      </LineChart>
    </ChartContainer>
  );
}

function ChartLegendRow({ series }: { series: Series[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
      {series.map((s) => (
        <span key={s.candidate.symbol} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: s.color }} />
          <span className="font-medium">{s.candidate.symbol}</span>
          <span className="text-muted-foreground">{s.pick ? "pick" : "benchmark"}</span>
        </span>
      ))}
    </div>
  );
}

export function PipelineView() {
  const ask = useAskAgent();
  const { pipeline, pipelineRunning, loadPipeline, broker, loadBroker, running } = useKosh(
    useShallow((s) => ({
      pipeline: s.pipeline,
      pipelineRunning: s.pipelineRunning,
      loadPipeline: s.loadPipeline,
      broker: s.broker,
      loadBroker: s.loadBroker,
      running: s.running
    }))
  );

  useEffect(() => {
    if (!pipeline) void loadPipeline();
    if (!broker) void loadBroker();
  }, [pipeline, broker, loadPipeline, loadBroker]);

  const series = useMemo(() => (pipeline ? chartSeries(pipeline) : []), [pipeline]);
  const stage = (id: PipelineStage["id"]) => pipeline?.stages.find((s) => s.id === id);
  const busy = pipelineRunning;
  const eligible = pipeline?.us.filter((c) => c.eligible).length ?? 0;

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Market pipeline"
        description="Live market data in, a rule-checked allocation out. The agent runs this same pipeline before it places a trade."
        actions={
          <>
            {pipeline && (
              <span className="text-muted-foreground text-sm">
                Ran {shortTime(pipeline.finishedAt)} · {(pipeline.durationMs / 1000).toFixed(1)}s
              </span>
            )}
            <Button onClick={() => loadPipeline(true)} disabled={busy}>
              {busy ? <LoaderCircleIcon className="animate-spin" /> : <PlayIcon />}
              {busy ? "Running…" : "Run now"}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:gap-6 xl:grid-cols-5">
        {STAGES.map((s, i) => (
          <Card key={s.id}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <s.icon className="text-muted-foreground size-4" />
                {s.label}
              </CardTitle>
              <CardAction>
                <Badge variant="outline">0{i + 1}</Badge>
              </CardAction>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-2">
              <p className="text-muted-foreground text-xs leading-relaxed">{s.hint}</p>
              <div className="mt-auto pt-1 text-sm font-medium">
                {busy || !pipeline ? <Skeleton className="h-4 w-3/4" /> : (stage(s.id)?.detail ?? "—")}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>30-day performance</CardTitle>
            <CardDescription>The picks against the S&amp;P 500 and Bitcoin, as % change over the window</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {pipeline ? (
              <>
                <ChartLegendRow series={series} />
                <PerformanceChart series={series} />
              </>
            ) : (
              <Skeleton className="h-[320px] w-full" />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Suggested allocation</CardTitle>
            <CardDescription>Top three eligible, capped by your position limit</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col">
            {pipeline ? <AllocationChart allocation={pipeline.allocation} cash={broker?.account?.cash} /> : <Skeleton className="h-[320px] w-full" />}
          </CardContent>
          <CardFooter>
            <Button className="w-full" onClick={() => ask(INVEST_PROMPT)} disabled={running || !pipeline || pipeline.allocation.length === 0}>
              Invest with the agent <ArrowRightIcon />
            </Button>
          </CardFooter>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>US universe</CardTitle>
          <CardDescription>Tradable on Alpaca, ranked by score; each one checked against your rules</CardDescription>
          <CardAction>{pipeline && <Badge variant="success">{eligible} eligible</Badge>}</CardAction>
        </CardHeader>
        <CardContent className={tableContent}>
          {!pipeline ? (
            <TableSkeleton rows={6} />
          ) : pipeline.us.length ? (
            <UniverseTable rows={pipeline.us} market="us" />
          ) : (
            <EmptyState icon={DatabaseIcon} title="No US market data">
              Add your Alpaca keys to .env.local to scan the US universe.
            </EmptyState>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Indian liquid funds</CardTitle>
          <CardDescription>AMFI NAVs for comparison; Alpaca cannot trade these</CardDescription>
          <CardAction>
            <Badge variant="outline">Reference</Badge>
          </CardAction>
        </CardHeader>
        <CardContent className={tableContent}>{pipeline ? <UniverseTable rows={pipeline.india} market="india" /> : <TableSkeleton rows={5} />}</CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Data sources</CardTitle>
            <CardDescription>Fetched in parallel on every run</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {pipeline
              ? pipeline.sources.map((src) => (
                  <div key={src.id} className="flex items-start gap-3">
                    <StatusDot tone={src.failed === 0 && src.ok > 0 ? "ok" : src.ok > 0 ? "warn" : "down"} className="mt-1.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{src.label}</p>
                      <p className="text-muted-foreground text-xs">{src.detail}</p>
                    </div>
                    <div className="text-end">
                      <Badge variant="outline">
                        {src.ok}/{src.ok + src.failed}
                      </Badge>
                      <p className="text-muted-foreground mt-1 text-xs tabular-nums">{src.ms} ms</p>
                    </div>
                  </div>
                ))
              : [0, 1].map((i) => <Skeleton key={i} className="h-10" />)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>How the score works</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm leading-relaxed">
            <p className="bg-muted rounded-md px-3 py-2 font-mono text-xs">score = annualised % − 25 × daily volatility %</p>
            <p className="text-muted-foreground">
              Steady yield ranks high and anything that swings ranks low, which is what idle cash needs. Bitcoin can show a bigger return than a T-bill fund and still score far below it.
            </p>
            <p className="text-muted-foreground">The rule filter is the same check the agent&apos;s orders go through, so an instrument marked eligible is one the agent is allowed to buy.</p>
          </CardContent>
        </Card>
      </div>

      {pipeline && pipeline.notes.length > 0 && (
        <ul className="text-muted-foreground space-y-1 text-xs">
          {pipeline.notes.map((n) => (
            <li key={n}>· {n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
