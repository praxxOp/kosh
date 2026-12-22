"use client";

import { useCallback, useEffect, useState } from "react";
import { HistoryIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { api } from "@/lib/kosh/client";
import { shortDateTime, summarizeInput, summarizeOutput, toolLabel } from "@/lib/kosh/labels";
import { ORDER_TOOLS } from "@/lib/kosh/policy/rules";
import type { ActionEvent } from "@/lib/kosh/types";
import { DecisionBadge, EmptyState, KpiCard, PageHeader, TableSkeleton, cardTable, tableContent } from "./ui";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "allowed", label: "Allowed" },
  { id: "blocked", label: "Blocked" },
  { id: "error", label: "Errors" }
];

export function ActivityView() {
  const [rows, setRows] = useState<ActionEvent[] | undefined>();
  const [filter, setFilter] = useState("all");
  const load = useCallback(
    () =>
      api<ActionEvent[]>("/api/audit?limit=300")
        .then(setRows)
        .catch((e) => toast.error(e.message)),
    []
  );
  useEffect(() => {
    void load();
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [load]);

  const clear = async () => {
    try {
      await api("/api/audit", { method: "DELETE" });
      setRows([]);
      toast.success("Activity cleared");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const all = rows ?? [];
  const visible = all.filter((r) => filter === "all" || r.decision === filter);
  const count = (id: string) => all.filter((r) => id === "all" || r.decision === id).length;
  const orders = all.filter((r) => ORDER_TOOLS.has(r.tool));
  const placed = orders.filter((r) => r.decision === "allowed").length;
  const stopped = orders.filter((r) => r.decision === "blocked").length;

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Activity"
        description="Every tool call the agent made: what it tried, the rule check, and what came back from the broker or the pipeline."
        actions={
          <>
            <Button variant="outline" onClick={load}>
              <RefreshCwIcon /> Refresh
            </Button>
            <Button variant="outline" onClick={clear} disabled={!all.length}>
              <Trash2Icon /> Clear
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:gap-6">
        <KpiCard title="Tool calls" value={rows ? all.length : "—"} sub="Logged in this store" badge={<Badge variant="outline">Last 300</Badge>} />
        <KpiCard title="Orders placed" value={rows ? placed : "—"} sub="Allowed by your rules and sent to Alpaca" badge={<Badge variant="success">Allowed</Badge>} />
        <KpiCard title="Orders stopped" value={rows ? stopped : "—"} sub="Blocked before they reached the broker" badge={<Badge variant="destructive">Blocked</Badge>} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Tool calls</CardTitle>
          <CardDescription>Newest first, refreshed every 10 seconds</CardDescription>
          <CardAction>
            <Tabs value={filter} onValueChange={setFilter}>
              <TabsList>
                {FILTERS.map((f) => (
                  <TabsTrigger key={f.id} value={f.id}>
                    {f.label}
                    <span className="text-muted-foreground tabular-nums">{count(f.id)}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </CardAction>
        </CardHeader>
        <CardContent className={tableContent}>
          {!rows ? (
            <TableSkeleton />
          ) : visible.length === 0 ? (
            <EmptyState icon={HistoryIcon} title="Nothing here yet">
              Ask the agent to do something and each call it makes lands in this log.
            </EmptyState>
          ) : (
            <Table className={cn("min-w-[960px]", cardTable)}>
              <TableHeader>
                <TableRow>
                  <TableHead>Time</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Details</TableHead>
                  <TableHead>Decision</TableHead>
                  <TableHead>Rule</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead>Source</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-muted-foreground whitespace-nowrap">{shortDateTime(r.ts)}</TableCell>
                    <TableCell className="font-medium whitespace-nowrap">{toolLabel(r.tool)}</TableCell>
                    <TableCell className="font-mono text-xs whitespace-nowrap">{summarizeInput(r) || "—"}</TableCell>
                    <TableCell>
                      <DecisionBadge decision={r.decision} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{r.ruleId ? <span className="text-red-600">{`${r.ruleId} · ${r.ruleTitle}`}</span> : <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="text-muted-foreground max-w-96 truncate text-xs" title={r.decision === "allowed" ? undefined : r.reason}>
                      {(r.decision === "allowed" ? summarizeOutput(r) : r.reason) ?? "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{r.taskId.startsWith("mcp-") ? "MCP" : "Agent"}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
