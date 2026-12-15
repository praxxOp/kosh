"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { api } from "@/lib/kosh/client";
import { toolLabel, usd } from "@/lib/kosh/labels";
import type { TradingRule } from "@/lib/kosh/types";
import { useKosh } from "./store";
import { Empty, PageHeader, Panel, Tag } from "./ui";

const BROKER_TOOLS = [
  "alpaca_get_account",
  "alpaca_get_quote",
  "alpaca_get_bars",
  "alpaca_get_positions",
  "alpaca_get_orders",
  "alpaca_place_order",
  "alpaca_place_crypto_order",
  "alpaca_close_all_positions",
  "alpaca_cancel_all_orders",
];

/** Actions a custom rule can block outright. */
const BLOCKABLE = [
  { id: "alpaca_place_crypto_order", label: "Crypto orders" },
  { id: "alpaca_close_all_positions", label: "Liquidate all" },
  { id: "alpaca_cancel_all_orders", label: "Cancel all orders" },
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
  blockSides: { label: "Blocked order sides", kind: "sides" },
};

const parseList = (s: string) =>
  [...new Set(s.split(/[,\s]+/).map((x) => x.trim().toUpperCase()).filter(Boolean))];

function ParamChips({ params }: { params: Record<string, unknown> }) {
  const entries = Object.entries(params).filter(([k, v]) => PARAMS[k] && v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0));
  if (entries.length === 0) return null;
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-2">
      {entries.map(([k, v]) => {
        const meta = PARAMS[k];
        return (
          <div key={k} className="space-y-1">
            <dt className="eyebrow text-[10px]">{meta.label}</dt>
            <dd className="flex flex-wrap gap-1">
              {meta.kind === "percent" && <span className="font-mono text-sm">{String(v)}%</span>}
              {meta.kind === "money" && <span className="font-mono text-sm">{usd(Number(v))}</span>}
              {meta.kind === "symbols" && (v as string[]).map((s) => <Tag key={s}>{s}</Tag>)}
              {meta.kind === "tools" && (v as string[]).map((t) => <Tag key={t}>{toolLabel(t)}</Tag>)}
              {meta.kind === "sides" && (v as string[]).map((s) => <Tag key={s}>{s}</Tag>)}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("rounded-sm border px-2 py-1 text-xs transition-colors", on ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:text-foreground")}>
      {children}
    </button>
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
    Object.fromEntries(Object.entries(rule?.params ?? {}).filter(([k]) => PARAMS[k]?.kind === "symbols").map(([k, v]) => [k, (v as string[]).join(", ")]))
  );
  const [saving, setSaving] = useState(false);

  // Which parameters the form shows: a built-in rule's own; for a custom rule, everything a custom rule can do.
  const keys = builtIn ? Object.keys(draft.params).filter((k) => PARAMS[k]) : ["blockSymbols", "maxNotionalUsd", "blockTools", "blockSides"];
  const setParam = (k: string, v: unknown) => setDraft((d) => ({ ...d, params: { ...d.params, [k]: v } }));
  const toggleIn = (k: string, item: string) => {
    const cur = (draft.params[k] as string[] | undefined) ?? [];
    setParam(k, cur.includes(item) ? cur.filter((x) => x !== item) : [...cur, item]);
  };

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
        <div className="grid gap-4">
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
            return (
              <div key={k} className="grid gap-2">
                <Label htmlFor={`p-${k}`}>{meta.label}</Label>
                {meta.kind === "symbols" && (
                  <Input id={`p-${k}`} placeholder="TSLA, NVDA, BTC/USD" value={text[k] ?? ""} onChange={(e) => setText({ ...text, [k]: e.target.value })} className="font-mono" />
                )}
                {(meta.kind === "money" || meta.kind === "percent") && (
                  <div className="relative">
                    <Input
                      id={`p-${k}`}
                      type="number"
                      min={0}
                      placeholder={meta.kind === "money" ? "25000" : "40"}
                      value={draft.params[k] === undefined ? "" : String(draft.params[k])}
                      onChange={(e) => setParam(k, e.target.value === "" ? undefined : Number(e.target.value))}
                      className="pr-10 font-mono"
                    />
                    <span className="text-muted-foreground absolute top-1/2 right-3 -translate-y-1/2 text-xs">{meta.kind === "money" ? "USD" : "%"}</span>
                  </div>
                )}
                {meta.kind === "tools" && (
                  <div className="flex flex-wrap gap-1.5">
                    {(k === "allowedBrokerTools" ? BROKER_TOOLS.map((id) => ({ id, label: toolLabel(id) })) : BLOCKABLE).map((t) => (
                      <Chip key={t.id} on={((draft.params[k] as string[] | undefined) ?? []).includes(t.id)} onClick={() => toggleIn(k, t.id)}>
                        {t.label}
                      </Chip>
                    ))}
                  </div>
                )}
                {meta.kind === "sides" && (
                  <div className="flex gap-1.5">
                    {["buy", "sell"].map((s) => (
                      <Chip key={s} on={((draft.params[k] as string[] | undefined) ?? []).includes(s)} onClick={() => toggleIn(k, s)}>
                        Block {s} orders
                      </Chip>
                    ))}
                  </div>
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

function RuleRow({ r, onToggle, onEdit, onDelete }: { r: TradingRule; onToggle: (on: boolean) => void; onEdit: () => void; onDelete?: () => void }) {
  return (
    <li className={cn("flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start", !r.enabled && "opacity-55")}>
      <span className="text-primary w-10 shrink-0 pt-0.5 font-mono text-xs">{r.id}</span>
      <div className="min-w-0 flex-1 space-y-3">
        <div className="space-y-0.5">
          <p className="text-sm font-medium">{r.title}</p>
          {r.description && <p className="text-muted-foreground text-sm">{r.description}</p>}
        </div>
        <ParamChips params={r.params} />
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button variant="ghost" size="icon-sm" aria-label="Edit" onClick={onEdit}>
          <Pencil />
        </Button>
        {onDelete && (
          <Button variant="ghost" size="icon-sm" aria-label="Delete" className="text-muted-foreground hover:text-loss" onClick={onDelete}>
            <Trash2 />
          </Button>
        )}
        <Switch className="ml-2" checked={r.enabled} onCheckedChange={onToggle} aria-label={r.enabled ? "Switch off" : "Switch on"} />
      </div>
    </li>
  );
}

export function RulesView() {
  const { rules, loadRules, setRules } = useKosh();
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState<TradingRule | undefined>();
  const [dialog, setDialog] = useState(false);
  const [dialogKey, setDialogKey] = useState(0);

  useEffect(() => {
    loadRules().finally(() => setLoaded(true));
  }, [loadRules]);

  const put = async (rule: TradingRule, note: string) => {
    try {
      setRules(await api<TradingRule[]>("/api/policies", { method: "PUT", body: JSON.stringify(rule) }));
      toast.success(note);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const remove = async (rule: TradingRule) => {
    try {
      setRules(await api<TradingRule[]>(`/api/policies?id=${encodeURIComponent(rule.id)}`, { method: "DELETE" }));
      toast.success(`${rule.title} removed`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const reset = async () => {
    setRules(await api<TradingRule[]>("/api/policies", { method: "POST", body: JSON.stringify({ action: "reset" }) }));
    toast.success("Rules reset to the defaults");
  };
  const openDialog = (rule?: TradingRule) => {
    setEditing(rule);
    setDialogKey((k) => k + 1);
    setDialog(true);
  };
  const save = async (d: Draft) => {
    if (editing) return put({ ...editing, ...(editing.source === "custom" ? { title: d.title, description: d.description } : {}), params: d.params }, `${editing.id} saved`);
    const id = `C${Date.now().toString(36).toUpperCase().slice(-4)}`;
    const category = d.params.blockTools && Object.keys(d.params).length === 1 ? "access" : "money";
    await put({ id, title: d.title, description: d.description, category, enabled: true, params: d.params, source: "custom" }, "Rule added. It applies to the next order.");
  };

  const builtIn = rules.filter((r) => r.source !== "custom");
  const custom = rules.filter((r) => r.source === "custom");
  const active = rules.filter((r) => r.enabled).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Guidelines"
        title="Trading rules"
        description="Every order the agent places is checked against these rules before it reaches the broker, and the pipeline uses the same check to mark what is eligible. Switch rules on or off, tune their limits, or write your own."
        actions={
          <>
            <span className="text-muted-foreground font-mono text-xs">
              {active}/{rules.length} on
            </span>
            <Button variant="outline" onClick={reset}>
              <RotateCcw /> Reset
            </Button>
            <Button onClick={() => openDialog()}>
              <Plus /> Add rule
            </Button>
          </>
        }
      />

      <Panel title="Built-in">
        {!loaded && rules.length === 0 ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
        ) : (
          <ul className="divide-y">
            {builtIn.map((r) => (
              <RuleRow key={r.id} r={r} onToggle={(on) => put({ ...r, enabled: on }, `${r.id} ${on ? "on" : "off"}`)} onEdit={() => openDialog(r)} />
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Your rules" action={<Button variant="ghost" size="sm" onClick={() => openDialog()}><Plus /> Add</Button>}>
        {custom.length ? (
          <ul className="divide-y">
            {custom.map((r) => (
              <RuleRow
                key={r.id}
                r={r}
                onToggle={(on) => put({ ...r, enabled: on }, `${r.title} ${on ? "on" : "off"}`)}
                onEdit={() => openDialog(r)}
                onDelete={() => remove(r)}
              />
            ))}
          </ul>
        ) : (
          <Empty title="No rules of your own yet">Block symbols you never want to hold, cap order sizes, or stop the agent from selling.</Empty>
        )}
      </Panel>

      <RuleDialog key={dialogKey} open={dialog} onOpenChange={setDialog} rule={editing} onSave={save} />
    </div>
  );
}
