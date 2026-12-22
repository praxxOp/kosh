"use client";

import { useEffect, useState } from "react";
import { PencilIcon, PlusIcon, RotateCcwIcon, ShieldPlusIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { useShallow } from "zustand/react/shallow";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { api } from "@/lib/kosh/client";
import { TOOL_LABELS, toolLabel, usd } from "@/lib/kosh/labels";
import type { TradingRule } from "@/lib/kosh/types";
import { useKosh } from "./store";
import { EmptyState, PageHeader } from "./ui";

/** Every broker action, reads first. */
const BROKER_TOOLS = Object.keys(TOOL_LABELS).filter((t) => t.startsWith("alpaca_"));

/** Actions a custom rule can block outright. */
const BLOCKABLE = [
  { id: "alpaca_place_crypto_order", label: "Crypto orders" },
  { id: "alpaca_close_all_positions", label: "Liquidate all" },
  { id: "alpaca_cancel_all_orders", label: "Cancel all orders" }
];

/** How each parameter reads, and how it is edited. Anything else is shown read-only. */
type Kind = "symbols" | "percent" | "money" | "tools" | "sides";
const PARAMS: Record<string, { label: string; kind: Kind }> = {
  allowedSymbols: { label: "Allowed instruments", kind: "symbols" },
  leveragedSymbols: { label: "Treated as leveraged", kind: "symbols" },
  blockSymbols: { label: "Never buy", kind: "symbols" },
  maxPctPerFund: { label: "Max share of the portfolio", kind: "percent" },
  maxNotionalUsd: { label: "Max order size", kind: "money" },
  allowedBrokerTools: { label: "Allowed broker actions", kind: "tools" },
  blockTools: { label: "Blocked actions", kind: "tools" },
  blockSides: { label: "Blocked order sides", kind: "sides" }
};

const parseList = (s: string) => [...new Set(s.split(/[,\s]+/).map((x) => x.trim().toUpperCase()).filter(Boolean))];

function ParamList({ params }: { params: Record<string, unknown> }) {
  const entries = Object.entries(params).filter(([k, v]) => PARAMS[k] && v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0));
  if (entries.length === 0) return null;
  return (
    <dl className="space-y-3">
      {entries.map(([k, v]) => {
        const meta = PARAMS[k];
        return (
          <div key={k} className="space-y-1.5">
            <dt className="text-muted-foreground text-xs">{meta.label}</dt>
            <dd className="flex flex-wrap gap-1.5">
              {meta.kind === "percent" && <span className="font-display text-xl">{String(v)}%</span>}
              {meta.kind === "money" && <span className="font-display text-xl">{usd(Number(v))}</span>}
              {meta.kind === "symbols" &&
                (v as string[]).map((s) => (
                  <Badge key={s} variant="outline">
                    {s}
                  </Badge>
                ))}
              {meta.kind === "tools" &&
                (v as string[]).map((t) => (
                  <Badge key={t} variant="secondary">
                    {toolLabel(t)}
                  </Badge>
                ))}
              {meta.kind === "sides" &&
                (v as string[]).map((s) => (
                  <Badge key={s} variant="secondary" className="capitalize">
                    {s} orders
                  </Badge>
                ))}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

type Draft = { title: string; description: string; params: Record<string, unknown> };

/**
 * Add a rule, or edit one. Built-in rules keep their name; only their limits change.
 * The parent remounts it (via key) each time it opens, so the form starts from the rule.
 */
function RuleDialog({ open, onOpenChange, rule, onSave }: { open: boolean; onOpenChange: (o: boolean) => void; rule?: TradingRule; onSave: (d: Draft) => Promise<void> }) {
  const builtIn = rule && rule.source !== "custom";
  const [draft, setDraft] = useState<Draft>(() => ({ title: rule?.title ?? "", description: rule?.description ?? "", params: rule ? structuredClone(rule.params) : {} }));
  const [text, setText] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(rule?.params ?? {})
        .filter(([k]) => PARAMS[k]?.kind === "symbols")
        .map(([k, v]) => [k, (v as string[]).join(", ")])
    )
  );
  const [saving, setSaving] = useState(false);

  // Which parameters the form shows: a built-in rule's own; for a custom rule, everything a custom rule can do.
  const keys = builtIn ? Object.keys(draft.params).filter((k) => PARAMS[k]) : ["blockSymbols", "maxNotionalUsd", "blockTools", "blockSides"];
  const setParam = (k: string, v: unknown) => setDraft((d) => ({ ...d, params: { ...d.params, [k]: v } }));

  const final = (): Draft => {
    const params = { ...draft.params };
    for (const [k, v] of Object.entries(text)) params[k] = parseList(v);
    for (const [k, v] of Object.entries(params)) if (v === undefined || v === "" || (Array.isArray(v) && v.length === 0 && !builtIn)) delete params[k];
    return { ...draft, title: draft.title.trim(), description: draft.description.trim(), params };
  };
  const valid = draft.title.trim() && (builtIn || Object.keys(final().params).length > 0);

  const save = async () => {
    setSaving(true);
    try {
      await onSave(final());
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{rule ? (builtIn ? `${rule.id} · ${rule.title}` : "Edit rule") : "New rule"}</DialogTitle>
          <DialogDescription>{builtIn ? "Tune this rule's limits. It applies to the next order the agent places." : "Name it, say why it exists, and pick what it stops."}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-5">
          {!builtIn && (
            <>
              <div className="grid gap-2">
                <Label htmlFor="rule-title">Rule</Label>
                <Input id="rule-title" placeholder="No single stocks" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="rule-desc">Why it exists</Label>
                <Textarea
                  id="rule-desc"
                  rows={2}
                  className="resize-none"
                  placeholder="Keep the cash in government paper until the quarterly review."
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                />
              </div>
            </>
          )}
          {keys.map((k) => {
            const meta = PARAMS[k];
            const selected = (draft.params[k] as string[] | undefined) ?? [];
            return (
              <div key={k} className="grid gap-2">
                <Label htmlFor={`p-${k}`}>{meta.label}</Label>
                {meta.kind === "symbols" && <Input id={`p-${k}`} placeholder="TSLA, NVDA, BTC/USD" value={text[k] ?? ""} onChange={(e) => setText({ ...text, [k]: e.target.value })} />}
                {(meta.kind === "money" || meta.kind === "percent") && (
                  <div className="relative">
                    <Input
                      id={`p-${k}`}
                      type="number"
                      min={0}
                      placeholder={meta.kind === "money" ? "25000" : "40"}
                      value={draft.params[k] === undefined ? "" : String(draft.params[k])}
                      onChange={(e) => setParam(k, e.target.value === "" ? undefined : Number(e.target.value))}
                      className="pe-12"
                    />
                    <span className="text-muted-foreground absolute top-1/2 right-3 -translate-y-1/2 text-xs">{meta.kind === "money" ? "USD" : "%"}</span>
                  </div>
                )}
                {meta.kind === "tools" && (
                  <ToggleGroup type="multiple" variant="outline" size="sm" className="flex-wrap" value={selected} onValueChange={(v) => setParam(k, v)}>
                    {(k === "allowedBrokerTools" ? BROKER_TOOLS.map((id) => ({ id, label: toolLabel(id) })) : BLOCKABLE).map((t) => (
                      <ToggleGroupItem key={t.id} value={t.id}>
                        {t.label}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                )}
                {meta.kind === "sides" && (
                  <ToggleGroup type="multiple" variant="outline" size="sm" value={selected} onValueChange={(v) => setParam(k, v)}>
                    {["buy", "sell"].map((s) => (
                      <ToggleGroupItem key={s} value={s}>
                        Block {s} orders
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                )}
              </div>
            );
          })}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!valid || saving}>
            Save rule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RuleCard({ r, onToggle, onEdit, onDelete }: { r: TradingRule; onToggle: (on: boolean) => void; onEdit: () => void; onDelete?: () => void }) {
  return (
    <Card className={cn("transition-opacity", !r.enabled && "opacity-60")}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Badge variant={r.source === "custom" ? "info" : "outline"}>{r.source === "custom" ? "Yours" : r.id}</Badge>
          <span className="truncate">{r.title}</span>
        </CardTitle>
        {r.description && <CardDescription className="line-clamp-2">{r.description}</CardDescription>}
        <CardAction>
          <Switch checked={r.enabled} onCheckedChange={onToggle} aria-label={r.enabled ? "Switch off" : "Switch on"} />
        </CardAction>
      </CardHeader>
      <CardContent>
        <ParamList params={r.params} />
      </CardContent>
      <CardFooter className="justify-between">
        <span className="text-muted-foreground text-xs">{r.enabled ? "Checked on every order" : "Switched off"}</span>
        <div className="flex gap-1">
          {onDelete && (
            <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-red-600" onClick={onDelete}>
              <Trash2Icon /> Delete
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onEdit}>
            <PencilIcon /> {r.source === "custom" ? "Edit" : "Edit limits"}
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}

export function RulesView() {
  const { rules, loadRules, setRules } = useKosh(useShallow((s) => ({ rules: s.rules, loadRules: s.loadRules, setRules: s.setRules })));
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState<TradingRule | undefined>();
  const [dialog, setDialog] = useState(false);
  const [dialogKey, setDialogKey] = useState(0);

  useEffect(() => {
    loadRules().finally(() => setLoaded(true));
  }, [loadRules]);

  // Every change returns the full rule list, which replaces the local copy.
  const update = async (request: Promise<TradingRule[]>, note: string) => {
    try {
      setRules(await request);
      toast.success(note);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const put = (rule: TradingRule, note: string) =>
    update(api<TradingRule[]>("/api/policies", { method: "PUT", body: JSON.stringify(rule) }), note);
  const remove = (rule: TradingRule) =>
    update(api<TradingRule[]>(`/api/policies?id=${encodeURIComponent(rule.id)}`, { method: "DELETE" }), `${rule.title} removed`);
  const reset = () =>
    update(api<TradingRule[]>("/api/policies", { method: "POST", body: JSON.stringify({ action: "reset" }) }), "Rules reset to the defaults");
  const openDialog = (rule?: TradingRule) => {
    setEditing(rule);
    setDialogKey((k) => k + 1);
    setDialog(true);
  };
  const save = async (d: Draft) => {
    if (editing) return put({ ...editing, ...(editing.source === "custom" ? { title: d.title, description: d.description } : {}), params: d.params }, `${editing.title} saved`);
    const id = `C${Date.now().toString(36).toUpperCase().slice(-4)}`;
    const category = d.params.blockTools && Object.keys(d.params).length === 1 ? "access" : "money";
    await put({ id, title: d.title, description: d.description, category, enabled: true, params: d.params, source: "custom" }, "Rule added. It applies to the next order.");
  };

  const builtIn = rules.filter((r) => r.source !== "custom");
  const custom = rules.filter((r) => r.source === "custom");
  const active = rules.filter((r) => r.enabled).length;

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Trading rules"
        description="Every order the agent places is checked against these rules before it reaches the broker, and the pipeline uses the same check to mark what is eligible."
        actions={
          <>
            <Badge variant="outline">
              {active}/{rules.length} on
            </Badge>
            <Button variant="outline" onClick={reset}>
              <RotateCcwIcon /> Reset
            </Button>
            <Button onClick={() => openDialog()}>
              <PlusIcon /> Add rule
            </Button>
          </>
        }
      />

      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold">Built-in</h2>
          <p className="text-muted-foreground text-sm">Switch them off or tune their limits.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6 2xl:grid-cols-3">
          {!loaded && rules.length === 0
            ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-48 rounded-xl" />)
            : builtIn.map((r) => <RuleCard key={r.id} r={r} onToggle={(on) => put({ ...r, enabled: on }, `${r.title} ${on ? "on" : "off"}`)} onEdit={() => openDialog(r)} />)}
        </div>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-base font-semibold">Your rules</h2>
          <p className="text-muted-foreground text-sm">Block symbols you never want to hold, cap order sizes, or stop the agent from selling.</p>
        </div>
        {custom.length ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6 2xl:grid-cols-3">
            {custom.map((r) => (
              <RuleCard key={r.id} r={r} onToggle={(on) => put({ ...r, enabled: on }, `${r.title} ${on ? "on" : "off"}`)} onEdit={() => openDialog(r)} onDelete={() => remove(r)} />
            ))}
          </div>
        ) : (
          <Card>
            <CardContent>
              <EmptyState
                icon={ShieldPlusIcon}
                title="No rules of your own yet"
                action={
                  <Button onClick={() => openDialog()}>
                    <PlusIcon /> Add a rule
                  </Button>
                }>
                Your rules sit on top of the built-in ones and apply to the next order.
              </EmptyState>
            </CardContent>
          </Card>
        )}
      </section>

      <RuleDialog key={dialogKey} open={dialog} onOpenChange={setDialog} rule={editing} onSave={save} />
    </div>
  );
}
