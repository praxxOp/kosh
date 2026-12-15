# Kosh

**An AI trading agent with a live market-data pipeline and Alpaca execution.**

Kosh pulls live market data, scores every instrument on yield against risk, and proposes an allocation. An LLM agent then reads that pipeline, checks the brokerage account and places real orders on Alpaca. You decide what it is allowed to trade.

![Kosh overview: account, top of the latest pipeline scan, suggested allocation and the agent](docs/screenshots/overview.png)

## Features

### 1. Market-data pipeline

One run, usually 1 to 2 seconds:

| Stage | What happens |
|---|---|
| Fetch | 35 days of daily bars and the latest trade for each US instrument from **Alpaca Market Data** (IEX feed and crypto), and 30 days of NAV history for ten Indian liquid and overnight funds from **mfapi.in** (AMFI data), all in parallel |
| Compute | 30-day return, annualised yield, daily volatility |
| Score | `annualised % − 25 × daily volatility %`, so steady yield ranks high and anything that swings ranks low |
| Rule filter | A $1,000 test buy of each instrument goes through the same rule engine as real orders, so "eligible" means the agent is allowed to buy it |
| Allocate | The top three eligible instruments, tilted 40 / 35 / 25 and capped by your position limit, with the rest kept as cash |

The universe ranges from T-bill ETFs (SGOV, BIL, USFR, SHV) to SPY, NVDA, a 3x leveraged ETF and Bitcoin, so you can watch the scoring and the rules separate them. A run is cached for 10 minutes, and concurrent callers share one in-flight run. The Pipeline page shows every stage, both data sources with timings, 30-day sparklines and the allocation.

<details>
<summary>Pipeline page</summary>

![The pipeline page: five stages, the scored US universe with rule checks, the allocation and the Indian fund reference](docs/screenshots/pipeline.png)

</details>

### 2. Trading agent on Alpaca

An LLM agent with streaming tool calls through OpenRouter. Any tool-capable model works; the default is `openai/gpt-4.1-mini`. Its tools:

- `kosh_run_pipeline`, `kosh_get_rules`
- `alpaca_get_account`, `alpaca_get_quote`, `alpaca_get_bars`, `alpaca_get_positions`, `alpaca_get_orders`
- `alpaca_place_order` (stocks and ETFs, sized in dollars, buy or sell), `alpaca_place_crypto_order`
- `alpaca_close_all_positions`, `alpaca_cancel_all_orders` (unreachable under the default rules)

Ask it to "invest 10% of my cash across the suggested allocation": it runs the pipeline, reads the account and places one order per instrument on your Alpaca paper account. The Agent page shows its work inline, with a live execution log of every call beside it.

![The agent runs the pipeline, reads the account and proposes orders; a Bitcoin order is blocked by a rule](docs/screenshots/agent.png)

### 3. Rules you set

Every order is checked against your rules before it reaches the broker. A blocked call never leaves the app, and the agent is told which rule stopped it.

| Built-in | Default |
|---|---|
| R1 Approved instruments only | SGOV, BIL, USFR, SHV |
| R2 No crypto, leverage or margin | Orders can never exceed cash on hand |
| R3 Max share in one position | 40% of the portfolio |
| R4 Max order size | $10,000 |
| R5 Least privilege on the broker | Only the read tools and `place_order` |

Built-in rules can be switched off or tuned. Your own rules can block symbols, cap order sizes, block crypto, liquidations or sells.

<details>
<summary>Rules page</summary>

![The rules page with the five built-in rules](docs/screenshots/rules.png)

</details>

### 4. Portfolio and activity

A live view of the Alpaca account (equity, cash, positions with P/L and weight, orders), and an activity log of every tool call with its rule decision and result.

<details>
<summary>Activity page</summary>

![The activity log: each tool call, its rule decision and the result](docs/screenshots/activity.png)

</details>

### 5. MCP endpoints

The broker tools and the pipeline are also served over MCP (streamable HTTP) at `/api/mcp/alpaca` and `/api/mcp/kosh`, so other agents and MCP clients can use them. Their calls go through the same rule check and activity log as the agent's. The endpoints have no authentication, so keep them on localhost or put them behind your own auth.

```bash
node scripts/test-mcp.mjs kosh http://localhost:3000     # lists the tools and calls kosh_get_rules
node scripts/test-mcp.mjs alpaca http://localhost:3000   # lists the tools and calls alpaca_get_account
```

## Architecture

Kosh is one Next.js app: a market-data pipeline, a streaming agent loop on the server, and two tool servers (the Alpaca broker and the pipeline) that are also exposed over MCP.

```mermaid
flowchart TD
    UI["Next.js app<br/>Overview, Pipeline, Agent, Portfolio, Rules, Activity"]
    PipeAPI["GET / POST /api/pipeline<br/>Cached run, or a fresh one"]
    ChatAPI["POST /api/chat<br/>SSE event stream"]
    Pipeline["Market-data pipeline<br/>Fetch, compute, score, rule filter, allocate"]
    Sources["Alpaca Market Data<br/>mfapi.in (AMFI NAVs)"]
    Agent["Agent loop<br/>lib/kosh/agent.ts"]
    LLM["OpenRouter<br/>Streaming tool calls"]
    Gateway["Action gateway<br/>executeAction"]
    Rules["Rule evaluator<br/>Built-in R1-R5 + your rules"]
    Proxy["AgntID MCP proxy<br/>Optional"]
    MCP["MCP endpoints<br/>/api/mcp/alpaca, /api/mcp/kosh"]
    Tools["Tool implementations<br/>Broker tools + kosh_run_pipeline"]
    Alpaca["Alpaca Trading API<br/>Paper account"]
    Store["Store<br/>Rules + activity: Supabase or memory"]
    Clients["Other MCP clients"]

    UI --> PipeAPI --> Pipeline
    UI --> ChatAPI --> Agent
    Pipeline --> Sources
    Pipeline -->|$1,000 test buy per instrument| Rules
    Agent <--> LLM
    Agent --> Gateway
    Clients --> MCP
    MCP --> Gateway
    Gateway --> Rules
    Gateway -->|allowed, AgntID session open| Proxy --> MCP
    Gateway -->|allowed| Tools
    Tools --> Alpaca
    Tools --> Pipeline
    Gateway -->|every result| Store
    Store -. rules .-> Rules
    Gateway -. action events .-> ChatAPI
    ChatAPI -. text + actions .-> UI
```

- **The pipeline and the agent share one function.** `/api/pipeline` and the agent's `kosh_run_pipeline` tool both call `getPipeline` in `lib/kosh/pipeline.ts`, which caches a run for 10 minutes, so the page and the agent see the same numbers. An instrument is "eligible" when a $1,000 test buy of it passes the same evaluator that real orders go through.
- **The model proposes; the gateway acts.** `app/api/chat/route.ts` streams `runAgent` events. The agent uses OpenRouter's OpenAI-compatible API and sends every tool call to `executeAction` in `lib/kosh/gateway/index.ts`.
- **One check for every caller.** The gateway evaluates the rules. For an order it first reads the account and positions, so position limits and the cash check use live numbers. A blocked call is logged and returned to the agent with the rule that stopped it, and never reaches Alpaca. Calls arriving on the MCP endpoints go through the same gateway.
- **AgntID is optional.** With `AGNTID_MCP_URL` set, allowed calls run inside an AgntID task on its proxy, which can deny on its own policies and calls back into the MCP endpoints. Kosh's rules are checked first, so a call through AgntID is checked on both sides.
- **Persistence.** `lib/kosh/store.ts` keeps rules and the activity log in Supabase when configured. If Supabase is unreachable it falls back to memory and retries after five minutes. Orders are real Alpaca paper orders.

Source map: [`pipeline`](lib/kosh/pipeline.ts), [`agent.ts`](lib/kosh/agent.ts), [`gateway`](lib/kosh/gateway/index.ts), [`rules`](lib/kosh/policy/rules.ts), [`Alpaca tools`](lib/kosh/tools/alpaca.ts), [`tool registry`](lib/kosh/tools/registry.ts), [`MCP handler`](lib/kosh/mcp-server.ts), [`AgntID session`](lib/kosh/gateway/agntid.ts) and [`store`](lib/kosh/store.ts).

## Run it

Needs Node.js 20.9 or newer.

```bash
npm install
cp .env.example .env.local    # then fill in your keys
npm run dev                   # http://localhost:3000 (use `npm run dev -- -p 3005` if 3000 is taken)
```

| Variable | Needed for |
|---|---|
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | The agent |
| `ALPACA_API_KEY`, `ALPACA_SECRET_KEY` | The US side of the pipeline, and trading. Free paper keys from the Alpaca dashboard |
| `ALPACA_PAPER` | `true` (default) trades the paper account |
| `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Optional. Persists rules and activity (run `supabase/schema.sql` first); without them an in-memory store is used |
| `AGNTID_MCP_URL` | Optional. See below |

The Indian fund data (mfapi.in) needs no key.

## Pages

| Route | What |
|---|---|
| `/` | Overview: account, top of the latest scan, allocation, positions, recent orders |
| `/pipeline` | The pipeline run, stage by stage |
| `/agent` | Chat with the agent, plus the execution log |
| `/portfolio` | Alpaca account, positions, orders |
| `/rules` | Trading rules |
| `/activity` | Every tool call and its rule decision |

## Code

| Path | What |
|---|---|
| `lib/kosh/pipeline.ts` | The market-data pipeline |
| `lib/kosh/tools/alpaca.ts` | Alpaca trading and market-data client, and the broker tools |
| `lib/kosh/agent.ts` | The agent loop (OpenRouter, streamed tool calls) |
| `lib/kosh/gateway/` | Every tool call passes through here: rule check, optional AgntID routing, activity log |
| `lib/kosh/policy/rules.ts` | Built-in rules and the evaluator |
| `lib/kosh/store.ts` | Supabase or in-memory store for rules and activity |
| `lib/kosh/mcp-server.ts` | The MCP endpoints (stateless streamable HTTP) |
| `app/api/*` | Pipeline, chat (SSE), broker, rules, activity, MCP endpoints |
| `app/(kosh)/` | The pages |
| `components/kosh/*` | The UI |
| `supabase/schema.sql` | Tables for the optional Supabase store |
| `scripts/` | MCP smoke test and AgntID probes |

Stack: Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4, shadcn/ui primitives, zustand, the OpenAI SDK against OpenRouter, the Alpaca REST APIs, Supabase, and the MCP TypeScript SDK.

## Origins

Kosh started at the AgntID Hackathon (Devfolio, Bengaluru, October 2026) as a treasury agent whose tool calls were checked at runtime by the AgntID runtime. That integration is still here and optional: set `AGNTID_MCP_URL` to an AgntID MCP proxy that mounts the two MCP endpoints above, and the agent's calls go through it inside an AgntID task. Kosh's own rule check still runs first.

## Limits

- Paper trading by default. US stock and ETF market orders placed outside market hours queue for the next open; crypto fills at any time.
- US yields are 30-day price returns. T-bill ETFs pay their interest out monthly, so their real yield is higher than the price return shows.
- Indian liquid funds are shown for comparison only; Alpaca cannot trade them.
- This is not investment advice.
