# Kosh

**An AI trading agent with a live market-data pipeline and Alpaca execution.**

Kosh pulls live market data, scores every instrument on yield against risk, and proposes an allocation. An LLM agent then reads that pipeline, checks the brokerage account and places real orders on Alpaca. You decide what it is allowed to trade.

![The Kosh agent turns down a Bitcoin order: the step names the rule that blocked it, beside the account, the suggested allocation and the rules in force](docs/screenshots/agent.png)

## Features

### 1. Trading agent on Alpaca

The agent is the home screen. It is an LLM agent with streaming tool calls through OpenRouter. Any tool-capable model works; the default is `openai/gpt-4.1-mini`. Its tools:

- `kosh_run_pipeline`, `kosh_get_rules`
- `alpaca_get_account`, `alpaca_get_quote`, `alpaca_get_bars`, `alpaca_get_positions`, `alpaca_get_orders`
- `alpaca_place_order` (stocks and ETFs, sized in dollars, buy or sell), `alpaca_place_crypto_order`
- `alpaca_close_all_positions`, `alpaca_cancel_all_orders` (unreachable under the default rules)

Ask it to "invest 10% of my cash across the suggested allocation": it runs the pipeline, reads the account and places one order per instrument on your Alpaca paper account. Each tool call appears inline as it happens, with a line saying what the agent is doing now. A blocked call names the rule that stopped it, and a placed order shows a receipt with its status. A panel beside the chat keeps the account, the pipeline's suggested allocation and the rules in force in view, with a second tab for every call made in the chat.

### 2. Market-data pipeline

One run, usually 1 to 2 seconds:

| Stage | What happens |
|---|---|
| Fetch | 35 days of daily bars and the latest trade for each US instrument from **Alpaca Market Data** (IEX feed and crypto), and 30 days of NAV history for ten Indian liquid and overnight funds from **mfapi.in** (AMFI data), all in parallel |
| Compute | 30-day return, annualised yield, daily volatility |
| Score | `annualised % − 25 × daily volatility %`, so steady yield ranks high and anything that swings ranks low |
| Rule filter | A $1,000 test buy of each instrument goes through the same rule engine as real orders, so "eligible" means the agent is allowed to buy it |
| Allocate | The top three eligible instruments, tilted 40 / 35 / 25 and capped by your position limit, with the rest kept as cash |

The universe ranges from T-bill ETFs (SGOV, BIL, USFR, SHV) to SPY, NVDA, a 3x leveraged ETF and Bitcoin, so you can watch the scoring and the rules separate them. A run is cached for 10 minutes, and concurrent callers share one in-flight run. The Pipeline page shows every stage, a 30-day performance chart of the picks against the S&P 500 and Bitcoin, the allocation as a donut sized to 10% of your cash, the scored universe with each rule check, and both data sources with timings.

<details>
<summary>Pipeline page</summary>

![The pipeline page: five stages, the scored US universe with rule checks, the allocation and the Indian fund reference](docs/screenshots/pipeline.png)

</details>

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

### 4. Overview, portfolio and activity

An Overview page with the account, the top of the latest scan, the allocation and recent orders on one screen; a live view of the Alpaca account (equity, cash, positions with P/L and weight, orders); and an activity log of every tool call with its rule decision, its result, and whether it came from the agent or an MCP client.

<details>
<summary>Overview page</summary>

![The overview: account, top of the latest pipeline scan and the suggested allocation](docs/screenshots/overview.png)

</details>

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
    UI["Next.js app<br/>Agent, Overview, Pipeline, Portfolio, Rules, Activity"]
    Sources["Alpaca Market Data<br/>mfapi.in (AMFI NAVs)"]
    Pipeline["Market-data pipeline<br/>Fetch, compute, score, rule filter, allocate"]
    Agent["Agent loop<br/>lib/kosh/agent.ts"]
    LLM["OpenRouter<br/>Streaming tool calls"]
    Clients["MCP clients<br/>/api/mcp/alpaca, /api/mcp/kosh"]
    Gateway["Action gateway<br/>executeAction"]
    Rules["Rule evaluator<br/>Built-in R1-R5 + your rules"]
    Tools["Tool implementations<br/>Broker tools + kosh_run_pipeline"]
    Store["Store<br/>Rules + activity: local file or Supabase"]
    Alpaca["Alpaca Trading API<br/>Paper account"]

    UI -->|"/api/pipeline"| Pipeline
    UI -->|"/api/chat, SSE"| Agent
    Sources --> Pipeline
    Agent <--> LLM
    Agent -->|every tool call| Gateway
    Clients --> Gateway
    Pipeline -->|"$1,000 test buy per instrument"| Rules
    Gateway --> Rules
    Gateway -->|allowed| Tools
    Gateway -->|every result| Store
    Tools --> Alpaca
```

- **The pipeline and the agent share one function.** `/api/pipeline` and the agent's `kosh_run_pipeline` tool both call `getPipeline` in `lib/kosh/pipeline.ts`, which caches a run for 10 minutes, so the page and the agent see the same numbers. An instrument is "eligible" when a $1,000 test buy of it passes the same evaluator that real orders go through.
- **The model proposes; the gateway acts.** `app/api/chat/route.ts` streams `runAgent` events. The agent uses OpenRouter's OpenAI-compatible API and sends every tool call to `executeAction` in `lib/kosh/gateway/index.ts`.
- **One check for every caller.** The gateway evaluates the rules. For an order it first reads the account and positions, so position limits and the cash check use live numbers. A blocked call is logged and returned to the agent with the rule that stopped it, and never reaches Alpaca. Calls arriving on the MCP endpoints go through the same gateway.
- **Persistence.** `lib/kosh/store.ts` saves rules and the activity log to `.kosh/data.json` in the project, so a local run keeps them across restarts with nothing to set up. Set the Supabase variables to use Supabase instead; if it becomes unreachable, Kosh falls back to the local file and retries after five minutes. Orders are real Alpaca paper orders.

Source map: [`pipeline`](lib/kosh/pipeline.ts), [`agent.ts`](lib/kosh/agent.ts), [`gateway`](lib/kosh/gateway/index.ts), [`rules`](lib/kosh/policy/rules.ts), [`Alpaca tools`](lib/kosh/tools/alpaca.ts), [`tool registry`](lib/kosh/tools/registry.ts), [`MCP handler`](lib/kosh/mcp-server.ts) and [`store`](lib/kosh/store.ts).

## Run it

Needs Node.js 20.9 or newer. You need two keys: an [OpenRouter](https://openrouter.ai) API key for the agent and free [Alpaca](https://alpaca.markets) paper-trading keys.

```bash
npm install
cp .env.example .env.local    # then fill in the OpenRouter and Alpaca keys
npm run dev                   # http://localhost:3000 (Next picks the next free port if 3000 is taken)
npm test                      # the rule engine's tests (Vitest)
```

| Variable | Needed for |
|---|---|
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | The agent |
| `ALPACA_API_KEY`, `ALPACA_SECRET_KEY` | The US side of the pipeline, and trading. Free paper keys from the Alpaca dashboard |
| `ALPACA_PAPER` | `true` (default) trades the paper account |
| `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Optional. Stores rules and activity in Supabase (run `supabase/schema.sql` first) instead of `.kosh/data.json` |

The Indian fund data (mfapi.in) needs no key. Rules and activity live in `.kosh/data.json` (git-ignored); delete it to start fresh.

## Pages

| Route | What |
|---|---|
| `/` | The agent: chat, with the account, allocation, rules and this chat's tool calls beside it |
| `/overview` | Account, top of the latest scan, allocation, positions, recent orders |
| `/pipeline` | The pipeline run, stage by stage |
| `/portfolio` | Alpaca account, positions, orders |
| `/rules` | Trading rules |
| `/activity` | Every tool call and its rule decision |

The interface is a shadcn/ui dashboard: a collapsible sidebar with ⌘K search, light and dark mode, and a theme customizer (colour presets, chart palette, fonts, radius, sidebar style) whose choices are kept in cookies.

## Code

| Path | What |
|---|---|
| `lib/kosh/pipeline.ts` | The market-data pipeline |
| `lib/kosh/tools/alpaca.ts` | Alpaca trading and market-data client, and the broker tools |
| `lib/kosh/agent.ts` | The agent loop (OpenRouter, streamed tool calls) |
| `lib/kosh/gateway/` | Every tool call passes through here: rule check, then the tool, then the activity log |
| `lib/kosh/policy/rules.ts` | Built-in rules and the evaluator |
| `lib/kosh/store.ts` | Local-file or Supabase store for rules and activity |
| `lib/kosh/mcp-server.ts` | The MCP endpoints (stateless streamable HTTP) |
| `app/api/*` | Pipeline, chat (SSE), broker, rules, activity, MCP endpoints |
| `app/(kosh)/` | The pages, inside the sidebar layout |
| `components/kosh/*` | The page views and the client store |
| `components/layout/`, `components/theme-customizer/` | Sidebar, header, theme customizer |
| `components/ui/` | shadcn/ui components, including the chat (prompt) components |
| `supabase/schema.sql` | Tables for the optional Supabase store |
| `scripts/test-mcp.mjs` | MCP smoke test |

Stack: Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS v4, shadcn/ui, Recharts, zustand, the OpenAI SDK against OpenRouter, the Alpaca REST APIs, the MCP TypeScript SDK, and optionally Supabase.

## Origins

Kosh started as a hackathon project (Devfolio, Bengaluru, October 2026) and has since been rebuilt as a standalone trading agent with its own rule engine.

## Limits

- Paper trading by default. US stock and ETF market orders placed outside market hours queue for the next open; crypto fills at any time.
- US yields are 30-day price returns. T-bill ETFs pay their interest out monthly, so their real yield is higher than the price return shows.
- Indian liquid funds are shown for comparison only; Alpaca cannot trade them.
- This is not investment advice.
