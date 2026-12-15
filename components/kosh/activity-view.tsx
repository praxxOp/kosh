"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { api } from "@/lib/kosh/client";
import { ENGINE_LABELS, shortDateTime, summarizeInput, summarizeOutput, toolLabel } from "@/lib/kosh/labels";
import type { ActionEvent } from "@/lib/kosh/types";
import { DecisionTag, Empty, PageHeader, Panel, td, th } from "./ui";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "allowed", label: "Allowed" },
  { id: "blocked", label: "Blocked" },
  { id: "error", label: "Errors" },
];

export function ActivityView() {
  const [rows, setRows] = useState<ActionEvent[] | undefined>();
  const [filter, setFilter] = useState("all");
  const load = useCallback(() => api<ActionEvent[]>("/api/audit?limit=300").then(setRows).catch((e) => toast.error(e.message)), []);
  useEffect(() => {
    void load();
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [load]);

  const clear = async () => {
    await api("/api/audit", { method: "DELETE" });
    await load();
    toast.success("Activity cleared");
  };

  const visible = (rows ?? []).filter((r) => filter === "all" || r.decision === filter);
  const count = (id: string) => (rows ?? []).filter((r) => id === "all" || r.decision === id).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Trade log"
        title="Activity"
        description="Every tool call the agent made: what it tried, the rule check, and what came back from the broker or the pipeline."
        actions={
          <>
            <Button variant="outline" onClick={load}>
              <RefreshCw /> Refresh
            </Button>
            <Button variant="outline" onClick={clear} disabled={!rows?.length}>
              <Trash2 /> Clear
            </Button>
          </>
        }
      />
      <Panel
        title={
          <div className="flex rounded-md border p-0.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={cn("rounded-sm px-2.5 py-1 text-xs transition-colors", filter === f.id ? "bg-muted text-foreground font-medium" : "text-muted-foreground hover:text-foreground")}>
                {f.label} <span className="text-muted-foreground font-mono">{count(f.id)}</span>
              </button>
            ))}
          </div>
        }>
        {rows && visible.length === 0 ? (
          <Empty title="Nothing here yet">Ask the agent to do something and each call it makes lands in this log.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b">
                <tr>
                  <th className={th}>Time</th>
                  <th className={th}>Action</th>
                  <th className={th}>Details</th>
                  <th className={th}>Decision</th>
                  <th className={th}>Rule</th>
                  <th className={th}>Result</th>
                  <th className={th}>Checked by</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {visible.map((r) => (
                  <tr key={r.id} className="hover:bg-muted/40">
                    <td className={cn(td, "text-muted-foreground font-mono text-xs whitespace-nowrap")}>{shortDateTime(r.ts)}</td>
                    <td className={cn(td, "font-medium whitespace-nowrap")}>{toolLabel(r.tool)}</td>
                    <td className={cn(td, "font-mono text-xs whitespace-nowrap")}>{summarizeInput(r) || "—"}</td>
                    <td className={td}>
                      <DecisionTag decision={r.decision} />
                    </td>
                    <td className={cn(td, "whitespace-nowrap")}>{r.ruleId ? <span className="text-loss">{`${r.ruleId} · ${r.ruleTitle}`}</span> : <span className="text-muted-foreground">—</span>}</td>
                    <td className={cn(td, "text-muted-foreground max-w-96 truncate text-xs")} title={r.decision === "allowed" ? undefined : r.reason}>
                      {(r.decision === "allowed" ? summarizeOutput(r) : r.reason) ?? "—"}
                    </td>
                    <td className={cn(td, "text-muted-foreground text-xs whitespace-nowrap")}>{ENGINE_LABELS[r.engine] ?? r.engine}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
