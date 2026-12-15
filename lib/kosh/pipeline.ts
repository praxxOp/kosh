import { randomUUID } from "node:crypto";
import { getBars, getLatestPrice } from "./tools/alpaca";
import { evaluate } from "./policy/rules";
import { getStore } from "./store";

/**
 * The market-data pipeline.
 *   1 fetch     daily bars + latest trade from Alpaca Market Data, NAV history from mfapi.in (AMFI)
 *   2 compute   30-day return, annualised yield, daily volatility
 *   3 score     reward steady yield, punish volatility
 *   4 filter    run every candidate through the user's trading rules
 *   5 allocate  split across the top eligible instruments, capped by the concentration rule
 * The output is "eligible vs excluded (and why)" plus an allocation, not a raw leaderboard.
 */

export const US_UNIVERSE = [
  { symbol: "SGOV", name: "iShares 0-3 Month Treasury Bond ETF", kind: "T-bill ETF" },
  { symbol: "BIL", name: "SPDR Bloomberg 1-3 Month T-Bill ETF", kind: "T-bill ETF" },
  { symbol: "USFR", name: "WisdomTree Floating Rate Treasury Fund", kind: "T-bill ETF" },
  { symbol: "SHV", name: "iShares Short Treasury Bond ETF", kind: "T-bill ETF" },
  { symbol: "SPY", name: "SPDR S&P 500 ETF", kind: "Equity ETF" },
  { symbol: "NVDA", name: "NVIDIA Corp", kind: "Single stock" },
  { symbol: "TQQQ", name: "ProShares UltraPro QQQ (3x)", kind: "Leveraged ETF" },
  { symbol: "BTC/USD", name: "Bitcoin", kind: "Crypto" },
];

// Direct-plan growth options of the largest Indian liquid / overnight funds (AMFI scheme codes).
export const INDIA_UNIVERSE = [
  { code: 119091, name: "HDFC Liquid Fund", kind: "Liquid" },
  { code: 120197, name: "ICICI Prudential Liquid Fund", kind: "Liquid" },
  { code: 118701, name: "Nippon India Liquid Fund", kind: "Liquid" },
  { code: 119800, name: "SBI Liquid Fund", kind: "Liquid" },
  { code: 119568, name: "Aditya Birla Sun Life Liquid Fund", kind: "Liquid" },
  { code: 120389, name: "Axis Liquid Fund", kind: "Liquid" },
  { code: 119766, name: "Kotak Liquid Fund", kind: "Liquid" },
  { code: 119110, name: "HDFC Overnight Fund", kind: "Overnight" },
  { code: 145536, name: "ICICI Prudential Overnight Fund", kind: "Overnight" },
  { code: 119833, name: "SBI Overnight Fund", kind: "Overnight" },
];

/** Volatility penalty in the score: annualised % minus this many times the daily stdev %. */
export const VOL_PENALTY = 25;

export interface Candidate {
  symbol: string;
  name: string;
  kind: string;
  market: "us" | "india";
  price?: number;
  return30d?: number; // percent
  annualized?: number; // percent
  volatility?: number; // percent, daily stdev
  score: number;
  /** Tradable on the broker and allowed by every rule. */
  eligible: boolean;
  excludedBy?: { ruleId: string; ruleTitle: string; reason: string };
  error?: string;
  /** Daily closes (or NAVs), oldest first, for the sparkline. */
  closes: number[];
}

export interface PipelineSource {
  id: "alpaca" | "mfapi";
  label: string;
  detail: string;
  ok: number;
  failed: number;
  ms: number;
}

export interface PipelineStage {
  id: "fetch" | "compute" | "score" | "filter" | "allocate";
  label: string;
  detail: string;
}

export interface PipelineRun {
  id: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  sources: PipelineSource[];
  stages: PipelineStage[];
  us: Candidate[];
  india: Candidate[];
  allocation: { symbol: string; name: string; pct: number }[];
  notes: string[];
}

function stats(closes: number[]) {
  if (closes.length < 5) return undefined;
  const first = closes[0];
  const last = closes[closes.length - 1];
  const r30 = ((last - first) / first) * 100;
  const days = closes.length - 1;
  const annualized = (Math.pow(last / first, 365 / Math.max(days, 1)) - 1) * 100;
  const rets = closes.slice(1).map((c, i) => (c - closes[i]) / closes[i]);
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const vol = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / rets.length) * 100;
  return { r30, annualized, vol };
}

const scoreOf = (s?: ReturnType<typeof stats>) => (s ? s.annualized - s.vol * VOL_PENALTY : -999);

async function timed<T>(fn: () => Promise<T>): Promise<{ value: T; ms: number }> {
  const t0 = performance.now();
  const value = await fn();
  return { value, ms: Math.round(performance.now() - t0) };
}

async function fetchUs(): Promise<Omit<Candidate, "eligible" | "excludedBy">[]> {
  if (!process.env.ALPACA_API_KEY) return [];
  return Promise.all(
    US_UNIVERSE.map(async (u) => {
      try {
        const [bars, quote] = await Promise.all([getBars(u.symbol, 35), getLatestPrice(u.symbol)]);
        const closes = bars.map((b) => b.c);
        const s = stats(closes);
        return { ...u, market: "us" as const, price: quote.price, return30d: s?.r30, annualized: s?.annualized, volatility: s?.vol, score: scoreOf(s), closes };
      } catch (e) {
        return { ...u, market: "us" as const, score: -999, closes: [], error: (e as Error).message.slice(0, 120) };
      }
    }),
  );
}

async function fetchIndia(): Promise<Candidate[]> {
  return Promise.all(
    INDIA_UNIVERSE.map(async (f): Promise<Candidate> => {
      const base = { symbol: String(f.code), name: f.name, kind: f.kind, market: "india" as const, eligible: false };
      try {
        const res = await fetch(`https://api.mfapi.in/mf/${f.code}`, { next: { revalidate: 3600 } });
        const json = (await res.json()) as { data: { date: string; nav: string }[] };
        const closes = json.data.slice(0, 31).reverse().map((d) => Number(d.nav));
        const s = stats(closes);
        return { ...base, price: closes[closes.length - 1], return30d: s?.r30, annualized: s?.annualized, volatility: s?.vol, score: scoreOf(s), closes };
      } catch (e) {
        return { ...base, score: -999, closes: [], error: (e as Error).message.slice(0, 120) };
      }
    }),
  );
}

/** Weights tilt towards the best score (40 / 35 / 25), each capped by the concentration rule; the rest stays in cash. */
function allocate(top: Candidate[], maxPct: number) {
  const tilt = [40, 35, 25].slice(0, top.length);
  const sum = tilt.reduce((a, b) => a + b, 0);
  return top.map((c, i) => ({ symbol: c.symbol, name: c.name, pct: Math.min(maxPct, Math.round((tilt[i] / sum) * 100)) })).filter((a) => a.pct > 0);
}

const pct = (n: number) => `${n.toFixed(2)}%`;

async function run(): Promise<PipelineRun> {
  const started = Date.now();
  const rules = await getStore().listRules();

  // 1 fetch (both sources in parallel)
  const [usRes, inRes] = await Promise.all([timed(fetchUs), timed(fetchIndia)]);

  // 4 filter: what would happen if the agent tried to buy $1,000 of it
  const us: Candidate[] = usRes.value
    .map((c) => {
      const tool = c.symbol.includes("/") ? "alpaca_place_crypto_order" : "alpaca_place_order";
      const r = evaluate(rules, { server: "alpaca", tool, input: { symbol: c.symbol, notional: 1000, side: "buy" } });
      const excludedBy = r.decision === "blocked" ? { ruleId: r.ruleId!, ruleTitle: r.ruleTitle!, reason: r.reason ?? "" } : undefined;
      return { ...c, eligible: !excludedBy && !c.error, excludedBy };
    })
    .sort((a, b) => Number(b.eligible) - Number(a.eligible) || b.score - a.score);
  const india = inRes.value.sort((a, b) => b.score - a.score);

  // 5 allocate
  const maxPct = Number(rules.find((r) => r.id === "R3" && r.enabled)?.params.maxPctPerFund ?? 100);
  const top = us.filter((c) => c.eligible && c.score > -999).slice(0, 3);
  const allocation = allocate(top, maxPct);
  const cash = 100 - allocation.reduce((s, a) => s + a.pct, 0);

  const scored = [...us, ...india].filter((c) => c.score > -999);
  // The headline pick is the best instrument the agent could actually trade.
  const best = [...us.filter((c) => c.score > -999)].sort((a, b) => b.score - a.score)[0] ?? india[0];
  const excluded = us.filter((c) => c.excludedBy).length;
  const okUs = us.filter((c) => !c.error).length;
  const okIn = india.filter((c) => !c.error).length;

  const sources: PipelineSource[] = [
    { id: "alpaca", label: "Alpaca Market Data", detail: "Daily bars and latest trades (IEX feed, crypto)", ok: okUs, failed: us.length - okUs, ms: usRes.ms },
    { id: "mfapi", label: "mfapi.in", detail: "AMFI NAV history for Indian liquid funds", ok: okIn, failed: india.length - okIn, ms: inRes.ms },
  ];
  const stages: PipelineStage[] = [
    { id: "fetch", label: "Fetch", detail: `${okUs + okIn} series in ${Math.max(usRes.ms, inRes.ms)} ms` },
    { id: "compute", label: "Compute", detail: `${scored.length} with 30-day return, yield and volatility` },
    { id: "score", label: "Score", detail: best ? `Top: ${best.market === "us" ? best.symbol : best.name} (${best.score.toFixed(2)})` : "Nothing to score" },
    { id: "filter", label: "Rule filter", detail: `${us.filter((c) => c.eligible).length} eligible, ${excluded} excluded` },
    {
      id: "allocate",
      label: "Allocate",
      detail: allocation.length ? allocation.map((a) => `${a.symbol} ${a.pct}%`).join(", ") + (cash > 0 ? `, cash ${cash}%` : "") : "No eligible instruments",
    },
  ];

  const notes = [
    !process.env.ALPACA_API_KEY ? "Alpaca keys are not set, so the US scan was skipped." : undefined,
    us.some((c) => c.kind === "T-bill ETF" && c.annualized !== undefined)
      ? "US yields are 30-day price returns. T-bill ETFs pay their interest out monthly, so their true yield is higher than the price return shows."
      : undefined,
    india.length ? `Indian liquid funds are shown for comparison; they are not tradable on Alpaca. Best right now: ${india[0]?.name} at ${india[0]?.annualized !== undefined ? pct(india[0].annualized) : "n/a"}.` : undefined,
  ].filter(Boolean) as string[];

  return {
    id: randomUUID(),
    startedAt: new Date(started).toISOString(),
    finishedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    sources,
    stages,
    us,
    india,
    allocation,
    notes,
  };
}

// The last run survives hot reloads; concurrent callers share one in-flight run.
const g = globalThis as unknown as { __koshPipeline?: { last?: PipelineRun; inflight?: Promise<PipelineRun> } };
const state = (g.__koshPipeline ??= {});
const FRESH_MS = 10 * 60_000;

export async function getPipeline(force = false): Promise<PipelineRun> {
  if (!force && state.last && Date.now() - Date.parse(state.last.finishedAt) < FRESH_MS) return state.last;
  state.inflight ??= run().finally(() => {
    state.inflight = undefined;
  });
  state.last = await state.inflight;
  return state.last;
}

export const lastPipeline = () => state.last;
