"use client";

import { create } from "zustand";
import { toast } from "sonner";
import { api, streamSse } from "@/lib/kosh/client";
import type { PipelineRun } from "@/lib/kosh/pipeline";
import type { ActionEvent, ConnectorStatus, Engine, TradingRule } from "@/lib/kosh/types";

export type { PipelineRun };

export interface Position {
  symbol: string;
  qty: number;
  avgEntryPrice: number;
  currentPrice: number;
  marketValue: number;
  unrealizedPl: number;
  unrealizedPlPct: number;
}

export interface Order {
  id: string;
  symbol: string;
  side: string;
  qty?: string;
  notional?: string;
  type: string;
  status: string;
  submittedAt: string;
  filledQty?: string;
  filledAvgPrice?: string;
}

export interface BrokerSnapshot {
  error?: string;
  paper?: boolean;
  account?: { cash: number; buyingPower: number; portfolioValue: number; multiplier: number };
  positions?: Position[];
  orders?: Order[];
  clock?: { isOpen: boolean; nextOpen: string; nextClose: string };
}

export type ChatMsg = { kind: "message"; id: string; role: "user" | "assistant"; content: string; streaming?: boolean; ts: string };
export type ActionItem = { kind: "action"; id: string; event: ActionEvent; ts: string };
export type TimelineItem = ChatMsg | ActionItem;

type AgentEvent =
  | { type: "task"; taskId: string; engine: Engine }
  | { type: "text"; delta: string }
  | { type: "status"; text: string }
  | { type: "action"; event: ActionEvent }
  | { type: "done"; stopReason?: string | null }
  | { type: "error"; message: string };

const uid = () => Math.random().toString(36).slice(2, 10);

const ORDER_TOOLS = new Set(["alpaca_place_order", "alpaca_place_crypto_order", "alpaca_close_all_positions", "alpaca_cancel_all_orders"]);

interface KoshState {
  // the agent conversation
  timeline: TimelineItem[];
  running: boolean;
  status: string;
  engine: Engine;
  abort?: AbortController;
  send: (text: string) => Promise<void>;
  stop: () => void;
  clear: () => void;

  // shared data
  connectors: ConnectorStatus[];
  broker?: BrokerSnapshot;
  pipeline?: PipelineRun;
  pipelineRunning: boolean;
  rules: TradingRule[];
  loadConnectors: () => Promise<void>;
  loadBroker: () => Promise<void>;
  loadPipeline: (force?: boolean) => Promise<void>;
  loadRules: () => Promise<void>;
  setRules: (rules: TradingRule[]) => void;
}

export const useKosh = create<KoshState>((set, get) => ({
  timeline: [],
  running: false,
  status: "",
  engine: "local",
  connectors: [],
  pipelineRunning: false,
  rules: [],

  send: async (text) => {
    const s = get();
    if (s.running || !text.trim()) return;
    // Consecutive assistant segments (text, tools, more text) go to the model as one reply.
    const history: { role: "user" | "assistant"; content: string }[] = [];
    for (const m of s.timeline) {
      if (m.kind !== "message" || !m.content) continue;
      const last = history[history.length - 1];
      if (last && last.role === "assistant" && m.role === "assistant") last.content += `

${m.content}`;
      else history.push({ role: m.role, content: m.content });
    }
    history.push({ role: "user", content: text });

    const now = new Date().toISOString();
    const abort = new AbortController();
    let replyId = uid();
    set((st) => ({
      running: true,
      status: "",
      abort,
      timeline: [
        ...st.timeline,
        { kind: "message", id: uid(), role: "user", content: text, ts: now },
        { kind: "message", id: replyId, role: "assistant", content: "", streaming: true, ts: now },
      ],
    }));
    let traded = false;
    const handle = (e: AgentEvent) => {
      switch (e.type) {
        case "task":
          set({ engine: e.engine });
          break;
        case "text":
          set((st) => ({
            timeline: st.timeline.map((m) => (m.kind === "message" && m.id === replyId ? { ...m, content: m.content + e.delta } : m)),
          }));
          break;
        case "action": {
          if (ORDER_TOOLS.has(e.event.tool) && e.event.decision === "allowed") traded = true;
          if (e.event.tool === "kosh_run_pipeline" && e.event.decision === "allowed") void get().loadPipeline();
          const item: ActionItem = { kind: "action", id: e.event.id, event: e.event, ts: e.event.ts };
          set((st) => {
            const timeline = [...st.timeline];
            const at = timeline.findIndex((m) => m.id === replyId);
            const reply = timeline[at];
            // Steps sit above the reply that follows them: before an empty reply, or after a reply
            // that already has text, which then continues in a fresh segment.
            if (reply && reply.kind === "message" && !reply.content) {
              timeline.splice(at, 0, item);
              return { timeline };
            }
            const next: ChatMsg = { kind: "message", id: uid(), role: "assistant", content: "", streaming: true, ts: e.event.ts };
            if (reply && reply.kind === "message") timeline[at] = { ...reply, streaming: false };
            replyId = next.id;
            return { timeline: [...timeline, item, next] };
          });
          break;
        }
        case "status":
          set({ status: e.text });
          break;
        case "error":
          toast.error(e.message);
          break;
        case "done":
          set({ status: "" });
          break;
      }
    };
    try {
      await streamSse<AgentEvent>("/api/chat", { history }, handle, abort.signal);
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast.error((e as Error).message);
    } finally {
      set((st) => {
        const finalId = replyId;
        const timeline = st.timeline
          .map((m) => (m.kind === "message" && m.streaming ? { ...m, streaming: false } : m))
          // An empty trailing segment means the reply ended on a tool call; drop it unless it is the only reply.
          .filter((m, i, all) => !(m.kind === "message" && m.id === finalId && !m.content && all[i - 1]?.kind === "action"));
        return { running: false, status: "", abort: undefined, timeline };
      });
      if (traded) void get().loadBroker();
    }
  },
  stop: () => get().abort?.abort(),
  clear: () => set({ timeline: [], status: "" }),

  loadConnectors: async () => {
    try {
      set({ connectors: await api<ConnectorStatus[]>("/api/connectors") });
    } catch {
      /* keep the previous status */
    }
  },
  loadBroker: async () => {
    try {
      set({ broker: await api<BrokerSnapshot>("/api/broker") });
    } catch (e) {
      set({ broker: { error: (e as Error).message } });
    }
  },
  loadPipeline: async (force = false) => {
    if (get().pipelineRunning) return;
    set({ pipelineRunning: true });
    try {
      set({ pipeline: await api<PipelineRun>("/api/pipeline", { method: force ? "POST" : "GET" }) });
    } catch (e) {
      toast.error(`Pipeline failed: ${(e as Error).message}`);
    } finally {
      set({ pipelineRunning: false });
    }
  },
  loadRules: async () => {
    try {
      set({ rules: await api<TradingRule[]>("/api/policies") });
    } catch (e) {
      toast.error((e as Error).message);
    }
  },
  setRules: (rules) => set({ rules }),
}));
