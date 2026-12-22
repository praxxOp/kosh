import fs from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ActionEvent, TradingRule } from "./types";
import { BUILT_IN_IDS, DEFAULT_RULES } from "./policy/rules";

export interface Store {
  kind: "local" | "supabase";
  listRules(): Promise<TradingRule[]>;
  upsertRule(rule: TradingRule): Promise<void>;
  deleteRule(id: string): Promise<void>;
  resetRules(): Promise<void>;
  appendAudit(e: ActionEvent): Promise<void>;
  listAudit(limit?: number): Promise<ActionEvent[]>;
  clearAudit(): Promise<void>;
}

/** Built-in rules first in numeric order, custom rules after. */
const ordered = (rules: TradingRule[]) =>
  [...rules].sort((a, b) => Number(BUILT_IN_IDS.has(b.id)) - Number(BUILT_IN_IDS.has(a.id)) || a.id.localeCompare(b.id, "en", { numeric: true }));

// ---------- local: a JSON file in the project (.kosh/data.json), kept in memory between writes ----------
type Mem = { rules: TradingRule[]; audit: ActionEvent[] };
export const LOCAL_FILE = process.env.KOSH_DATA_FILE ?? path.join(process.cwd(), ".kosh", "data.json");

function load(): Mem {
  try {
    const data = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ LOCAL_FILE, "utf8")) as Partial<Mem>;
    if (Array.isArray(data.rules) && Array.isArray(data.audit)) {
      const missing = DEFAULT_RULES.filter((d) => !data.rules!.some((r) => r.id === d.id));
      return { rules: [...data.rules, ...structuredClone(missing)], audit: data.audit };
    }
  } catch {
    /* first run, or an unreadable file: start from the defaults */
  }
  return { rules: structuredClone(DEFAULT_RULES), audit: [] };
}

// Survives hot reloads via globalThis. On a read-only disk (serverless hosts) writes stop and data stays in memory.
const g = globalThis as unknown as { __koshLocal?: { mem: Mem; writable: boolean } };
const local = (g.__koshLocal ??= { mem: load(), writable: true });
const mem = local.mem;

function save() {
  if (!local.writable) return;
  try {
    fs.mkdirSync(/*turbopackIgnore: true*/ path.dirname(LOCAL_FILE), { recursive: true });
    fs.writeFileSync(/*turbopackIgnore: true*/ LOCAL_FILE, JSON.stringify(mem, null, 1));
  } catch (e) {
    local.writable = false;
    console.warn(`[store] cannot write ${LOCAL_FILE}; rules and activity stay in memory: ${(e as Error).message}`);
  }
}

/** Whether the local store is saving to disk (false on a read-only host). */
export const localPersisted = () => local.writable;

const localStore: Store = {
  kind: "local",
  listRules: async () => ordered(mem.rules),
  upsertRule: async (rule) => {
    const i = mem.rules.findIndex((r) => r.id === rule.id);
    if (i >= 0) mem.rules[i] = rule;
    else mem.rules.push(rule);
    save();
  },
  deleteRule: async (id) => {
    mem.rules = mem.rules.filter((r) => r.id !== id);
    save();
  },
  resetRules: async () => {
    mem.rules = structuredClone(DEFAULT_RULES);
    save();
  },
  appendAudit: async (e) => {
    mem.audit.unshift(e);
    if (mem.audit.length > 500) mem.audit.length = 500;
    save();
  },
  listAudit: async (limit = 200) => mem.audit.slice(0, limit),
  clearAudit: async () => {
    mem.audit = [];
    save();
  },
};

// ---------- supabase (see supabase/schema.sql) ----------
function supabaseStore(sb: SupabaseClient): Store {
  const ruleRow = (r: TradingRule) => ({ id: r.id, title: r.title, description: r.description, category: r.category, enabled: r.enabled, params: r.params, source: r.source });
  const rowRule = (x: Record<string, unknown>): TradingRule => ({
    id: String(x.id),
    title: String(x.title),
    description: String(x.description ?? ""),
    category: x.category as TradingRule["category"],
    enabled: Boolean(x.enabled),
    params: (x.params as Record<string, unknown>) ?? {},
    source: (x.source as TradingRule["source"]) ?? "custom",
  });
  const auditRow = (e: ActionEvent) => ({
    id: e.id, task_id: e.taskId, ts: e.ts, server: e.server, tool: e.tool, input: e.input,
    decision: e.decision, rule_id: e.ruleId ?? null, rule_title: e.ruleTitle ?? null, reason: e.reason ?? null, output: e.output ?? null,
  });
  const rowAudit = (x: Record<string, unknown>): ActionEvent => ({
    id: String(x.id), taskId: String(x.task_id), ts: String(x.ts),
    server: x.server as ActionEvent["server"], tool: String(x.tool), input: (x.input as Record<string, unknown>) ?? {},
    decision: x.decision as ActionEvent["decision"], ruleId: (x.rule_id as string) ?? undefined, ruleTitle: (x.rule_title as string) ?? undefined,
    reason: (x.reason as string) ?? undefined, output: x.output ?? undefined,
  });
  const throwIf = (error: { message: string } | null) => {
    if (error) throw new Error(error.message);
  };
  const seed = async (rules: TradingRule[]) => {
    if (rules.length) throwIf((await sb.from("policy_rules").upsert(rules.map(ruleRow))).error);
  };

  return {
    kind: "supabase",
    listRules: async () => {
      const { data, error } = await sb.from("policy_rules").select("*");
      throwIf(error);
      let rules = (data ?? []).map(rowRule);
      // Built-in rows whose id is no longer a built-in (an older seed) are replaced by the current built-ins once.
      const stale = rules.filter((r) => r.source !== "custom" && !BUILT_IN_IDS.has(r.id));
      if (stale.length) {
        throwIf((await sb.from("policy_rules").delete().neq("source", "custom")).error);
        rules = rules.filter((r) => r.source === "custom");
      }
      const missing = DEFAULT_RULES.filter((d) => !rules.some((r) => r.id === d.id));
      if (missing.length) {
        await seed(missing);
        rules = [...rules, ...structuredClone(missing)];
      }
      return ordered(rules);
    },
    upsertRule: async (rule) => throwIf((await sb.from("policy_rules").upsert(ruleRow(rule))).error),
    deleteRule: async (id) => throwIf((await sb.from("policy_rules").delete().eq("id", id)).error),
    resetRules: async () => {
      throwIf((await sb.from("policy_rules").delete().neq("id", "")).error);
      await seed(DEFAULT_RULES);
    },
    appendAudit: async (e) => throwIf((await sb.from("audit_events").insert(auditRow(e))).error),
    listAudit: async (limit = 200) => {
      const { data, error } = await sb.from("audit_events").select("*").order("ts", { ascending: false }).limit(limit);
      throwIf(error);
      return (data ?? []).map(rowAudit);
    },
    clearAudit: async () => throwIf((await sb.from("audit_events").delete().neq("id", "")).error),
  };
}

/**
 * Supabase when configured, otherwise the local file. Any Supabase failure falls back to the local store for
 * that call; a network failure (project paused or gone) skips Supabase entirely for five minutes so calls stay fast.
 */
function safe(primary: Store, fallback: Store): Store {
  let downUntil = 0;
  const wrap = <K extends keyof Store>(k: K): Store[K] =>
    ((...args: unknown[]) => {
      const run = (s: Store) => (s[k] as (...a: unknown[]) => Promise<unknown>)(...args);
      if (Date.now() < downUntil) return run(fallback);
      return run(primary).catch((e: Error) => {
        if (/fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|timed out/i.test(e.message)) downUntil = Date.now() + 5 * 60_000;
        console.warn(`[store] supabase ${String(k)} failed, using the local store: ${e.message}`);
        return run(fallback);
      });
    }) as Store[K];
  return {
    get kind() {
      return Date.now() < downUntil ? fallback.kind : primary.kind;
    },
    listRules: wrap("listRules"), upsertRule: wrap("upsertRule"), deleteRule: wrap("deleteRule"), resetRules: wrap("resetRules"),
    appendAudit: wrap("appendAudit"), listAudit: wrap("listAudit"), clearAudit: wrap("clearAudit"),
  };
}

/** Supabase is configured but unreachable, so the local store is standing in. */
export const storeDegraded = () => Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) && getStore().kind === "local";

let store: Store | undefined;
export function getStore(): Store {
  if (store) return store;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  store = url && key ? safe(supabaseStore(createClient(url, key, { auth: { persistSession: false } })), localStore) : localStore;
  return store;
}
