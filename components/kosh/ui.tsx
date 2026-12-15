"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Decision } from "@/lib/kosh/types";

/** The page's title row: what this is, one line on what it does, and its actions. */
export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrow?: string }) {
  return (
    <div className="flex flex-col gap-4 pb-6 md:flex-row md:items-end md:justify-between">
      <div className="max-w-2xl space-y-1.5">
        {eyebrow && <p className="text-primary font-mono text-[11px] font-medium tracking-[0.14em] uppercase">{eyebrow}</p>}
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-muted-foreground text-sm leading-relaxed">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** A bordered block with a small mono caption bar. */
export function Panel({ title, action, children, className, bodyClassName }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={cn("bg-card min-w-0 rounded-md border", className)}>
      {(title || action) && (
        <header className="flex min-h-11 items-center justify-between gap-3 border-b px-4 py-2">
          {typeof title === "string" ? <h2 className="eyebrow">{title}</h2> : title}
          {action}
        </header>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "gain" | "loss" }) {
  return (
    <div className="min-w-0 space-y-1 px-4 py-4">
      <p className="eyebrow">{label}</p>
      <p className={cn("truncate font-mono text-2xl font-medium tabular-nums", tone === "gain" && "text-gain", tone === "loss" && "text-loss")}>{value}</p>
      {sub && <p className="text-muted-foreground truncate text-xs">{sub}</p>}
    </div>
  );
}

export type TagTone = "neutral" | "gain" | "loss" | "warn" | "accent";

const TAG_TONES: Record<TagTone, string> = {
  neutral: "border-border text-muted-foreground",
  gain: "border-gain/30 bg-gain/10 text-gain",
  loss: "border-loss/30 bg-loss/10 text-loss",
  warn: "border-warn/30 bg-warn/10 text-warn",
  accent: "border-primary/30 bg-primary/10 text-primary",
};

export function Tag({ tone = "neutral", children, className, title }: { tone?: TagTone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-sm border px-1.5 font-mono text-[10.5px] font-medium tracking-wide whitespace-nowrap uppercase [&_svg]:size-3",
        TAG_TONES[tone],
        className
      )}>
      {children}
    </span>
  );
}

const DECISION: Record<Decision, { tone: TagTone; label: string }> = {
  allowed: { tone: "gain", label: "Allowed" },
  blocked: { tone: "loss", label: "Blocked" },
  error: { tone: "neutral", label: "Error" },
};

/** Rows written by the hackathon build can carry decisions this build no longer makes. */
export function DecisionTag({ decision }: { decision: string }) {
  const d = DECISION[decision as Decision] ?? { tone: "warn" as const, label: decision };
  return <Tag tone={d.tone}>{d.label}</Tag>;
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
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={cn(up ? "text-gain" : "text-loss", className)} aria-hidden>
      <path d={`${line} L${width},${height} L0,${height} Z`} fill="currentColor" opacity={0.1} />
      <path d={line} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** A signed number in gain / loss colour. */
export function Delta({ value, format }: { value?: number; format: (n: number) => string }) {
  if (value === undefined || Number.isNaN(value)) return <span className="text-muted-foreground">—</span>;
  return <span className={cn("tabular-nums", value > 0 ? "text-gain" : value < 0 ? "text-loss" : "text-muted-foreground")}>{format(value)}</span>;
}

export function Empty({ title, children, className }: { title: string; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-1.5 px-6 py-12 text-center", className)}>
      <p className="text-sm font-medium">{title}</p>
      {children && <div className="text-muted-foreground max-w-sm text-sm">{children}</div>}
    </div>
  );
}

/** Simple table cells so every table on the desk lines up the same way. */
export const th = "eyebrow h-9 px-4 text-left align-middle font-normal whitespace-nowrap";
export const td = "px-4 py-2.5 align-middle";
export const num = "text-right font-mono tabular-nums";
