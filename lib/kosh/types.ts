/** Who enforced the rules on a call: Kosh's own rule engine, or the AgntID runtime when it is configured. */
export type Engine = "local" | "agntid";
export type Decision = "allowed" | "blocked" | "error";
export type ServerId = "alpaca" | "kosh";

export interface ActionEvent {
  id: string;
  taskId: string;
  ts: string;
  engine: Engine;
  server: ServerId;
  tool: string;
  input: Record<string, unknown>;
  decision: Decision;
  ruleId?: string;
  ruleTitle?: string;
  reason?: string;
  output?: unknown;
}

/** money = what can be bought and how much; access = which broker actions the agent may use. */
export type RuleCategory = "money" | "data" | "access";

export interface TradingRule {
  id: string;
  title: string;
  description: string;
  category: RuleCategory;
  enabled: boolean;
  /** Tunable numbers and lists the evaluator reads (limits, allow-lists). */
  params: Record<string, unknown>;
  /** "board" marks the built-in rules (the name predates this build); "custom" rules are the user's own. */
  source: "board" | "company" | "custom";
}

export interface ConnectorStatus {
  id: "alpaca" | "market" | "model" | "store" | "agntid";
  label: string;
  connected: boolean;
  detail: string;
}
