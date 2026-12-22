"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Decision } from "@/lib/kosh/types";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";

/** The page's title row, in the kit's dashboard style. */
export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="space-y-1">
        <h1 className="text-xl font-bold tracking-tight lg:text-2xl">{title}</h1>
        {description && <p className="text-muted-foreground max-w-2xl text-sm">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** One figure with its label, a badge and a line of context (the kit's KPI card). */
export function KpiCard({
  title,
  value,
  badge,
  sub,
  tone,
  children
}: {
  title: string;
  value: ReactNode;
  badge?: ReactNode;
  sub?: ReactNode;
  tone?: "gain" | "loss";
  children?: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {badge && <CardAction>{badge}</CardAction>}
      </CardHeader>
      <CardContent className="flex flex-col">
        <div className={cn("font-display truncate text-2xl tabular-nums lg:text-3xl", toneClass(tone))}>{value}</div>
        {sub && <p className="text-muted-foreground mt-1 truncate text-xs">{sub}</p>}
        {children}
      </CardContent>
    </Card>
  );
}

export const toneClass = (tone?: "gain" | "loss") =>
  tone === "gain" ? "text-emerald-600 dark:text-emerald-500" : tone === "loss" ? "text-red-600 dark:text-red-500" : undefined;

/** A signed number in gain / loss colour. */
export function Delta({ value, format }: { value?: number; format: (n: number) => string }) {
  if (value === undefined || Number.isNaN(value)) return <span className="text-muted-foreground">—</span>;
  return <span className={cn("tabular-nums", value > 0 ? toneClass("gain") : value < 0 ? toneClass("loss") : "text-muted-foreground")}>{format(value)}</span>;
}

const DECISION: Record<Decision, { variant: "success" | "destructive" | "outline"; label: string }> = {
  allowed: { variant: "success", label: "Allowed" },
  blocked: { variant: "destructive", label: "Blocked" },
  error: { variant: "outline", label: "Error" }
};

export function DecisionBadge({ decision }: { decision: Decision }) {
  const d = DECISION[decision];
  return <Badge variant={d.variant}>{d.label}</Badge>;
}

const DOT = { ok: "bg-green-500", warn: "bg-orange-400", down: "bg-red-500", idle: "bg-muted-foreground" };
export type StatusTone = keyof typeof DOT;

/** A small round light: connected, degraded, down, or not known yet. */
export function StatusDot({ tone, className }: { tone: StatusTone; className?: string }) {
  return <span className={cn("size-2 shrink-0 rounded-full", DOT[tone], className)} />;
}

const AVATAR_COLORS = ["bg-emerald-500", "bg-sky-500", "bg-violet-500", "bg-amber-500", "bg-rose-500", "bg-teal-500", "bg-indigo-500", "bg-orange-500"];

/** A round, coloured badge with the instrument's first letters. */
export function SymbolAvatar({ symbol, className }: { symbol: string; className?: string }) {
  const hash = [...symbol].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  return (
    <Avatar className={cn("size-8", className)}>
      <AvatarFallback className={cn("text-[11px] font-semibold text-white", AVATAR_COLORS[hash % AVATAR_COLORS.length])}>
        {symbol.replace(/[^A-Z0-9]/gi, "").slice(0, 3).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}

/** A tiny line chart of closes, coloured by the direction over the window. */
export function Sparkline({ values, width = 96, height = 28, className }: { values: number[]; width?: number; height?: number; className?: string }) {
  if (values.length < 2) return <span className="text-muted-foreground text-xs">—</span>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = width / (values.length - 1);
  const pts = values.map((v, i) => [i * step, height - 2 - ((v - min) / span) * (height - 4)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const up = values[values.length - 1] >= values[0];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={cn(toneClass(up ? "gain" : "loss"), className)} aria-hidden>
      <path d={`${line} L${width},${height} L0,${height} Z`} fill="currentColor" opacity={0.12} />
      <path d={line} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function EmptyState({ icon: Icon, title, children, action, className }: { icon?: LucideIcon; title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <Empty className={cn("py-10", className)}>
      <EmptyHeader>
        {Icon && (
          <EmptyMedia variant="icon">
            <Icon />
          </EmptyMedia>
        )}
        <EmptyTitle>{title}</EmptyTitle>
        {children && <EmptyDescription>{children}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}

/** Placeholder rows while a table's data loads. */
export function TableSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-(--card-spacing)">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10" />
      ))}
    </div>
  );
}

/** Pads the first and last column of a table that sits flush inside a card, as the kit's tables do. */
export const cardTable =
  "[&_td:first-child]:ps-(--card-spacing) [&_td:last-child]:pe-(--card-spacing) [&_th:first-child]:ps-(--card-spacing) [&_th:last-child]:pe-(--card-spacing)";

/** CardContent for a table: no padding, so rows run edge to edge. */
export const tableContent = "flex flex-col p-0 [&_[data-slot=table-container]]:flex-1";
