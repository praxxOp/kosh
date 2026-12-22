export type Decision = "allowed" | "blocked" | "error";
export type ServerId = "alpaca" | "kosh";

export interface ActionEvent {
  id: string;
  taskId: string;
  ts: string;
  server: ServerId;
  tool: string;
  input: Record<string, unknown>;
  decision: Decision;
  ruleId?: string;
  ruleTitle?: string;
  reason?: string;
  output?: unknown;
}

/** What the agent loop streams to the browser (one SSE message each). */
export type AgentEvent =
  | { type: "task"; taskId: string }
  | { type: "text"; delta: string }
  | { type: "status"; text: string }
  | { type: "action"; event: ActionEvent }
  | { type: "done"; stopReason: string | null }
  | { type: "error"; message: string };

/** money = what can be bought and how much; access = which broker actions the agent may use. */
export type RuleCategory = "money" | "access";

export interface TradingRule {
  id: string;
  title: string;
  description: string;
  category: RuleCategory;
  enabled: boolean;
  /** Tunable numbers and lists the evaluator reads (limits, allow-lists). */
  params: Record<string, unknown>;
  /** "board" marks the built-in rules; "custom" rules are the user's own. */
  source: "board" | "custom";
}

export interface ConnectorStatus {
  id: "alpaca" | "market" | "model" | "store";
  label: string;
  connected: boolean;
  detail: string;
}

// ---------- the Alpaca account, as the broker tools return it ----------

export interface Account {
  id: string;
  status: string;
  currency: string;
  cash: number;
  buyingPower: number;
  portfolioValue: number;
  multiplier: number;
}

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

export interface MarketClock {
  isOpen: boolean;
  nextOpen: string;
  nextClose: string;
  timestamp: string;
}

/** GET /api/broker: everything the Portfolio page shows, or the reason Alpaca could not be read. */
export interface BrokerSnapshot {
  error?: string;
  paper?: boolean;
  account?: Account;
  positions?: Position[];
  orders?: Order[];
  clock?: MarketClock;
}
