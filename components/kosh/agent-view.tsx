"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useShallow } from "zustand/react/shallow";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  BotIcon,
  CheckCircle2Icon,
  ChevronRightIcon,
  CopyIcon,
  PanelRightIcon,
  PlusIcon,
  SparklesIcon,
  SquareIcon,
  XCircleIcon
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChatContainer } from "@/components/ui/custom/prompt/chat-container";
import { Input as PromptInput, PromptInputAction, PromptInputActions, PromptInputTextarea } from "@/components/ui/custom/prompt/input";
import { PromptLoader } from "@/components/ui/custom/prompt/loader";
import { Markdown } from "@/components/ui/custom/prompt/markdown";
import { Message, MessageAction, MessageActions } from "@/components/ui/custom/prompt/message";
import { PromptScrollButton } from "@/components/ui/custom/prompt/scroll-button";
import { Suggestion } from "@/components/ui/custom/prompt/suggestion";
import Logo from "@/components/layout/logo";
import { cn } from "@/lib/utils";
import { shortTime, summarizeInput, summarizeOutput, toolLabel, usd } from "@/lib/kosh/labels";
import { ORDER_TOOLS } from "@/lib/kosh/policy/rules";
import type { ActionEvent, Decision } from "@/lib/kosh/types";
import { useKosh, type ActionItem, type ChatMsg, type TimelineItem } from "./store";
import { EXAMPLES, INVEST_PROMPT, STARTERS } from "./prompts";
import { OrderStatus } from "./portfolio-view";
import { DecisionBadge, EmptyState, StatusDot, SymbolAvatar } from "./ui";

// ---------- the conversation, grouped into turns ----------

type Part = { kind: "text"; msg: ChatMsg } | { kind: "steps"; id: string; items: ActionItem[] };
type Turn = { id: string; user?: ChatMsg; parts: Part[] };

/** One turn per user message: the agent's text and tool calls that follow it, with consecutive calls folded together. */
function toTurns(timeline: TimelineItem[]): Turn[] {
  const turns: Turn[] = [];
  for (const item of timeline) {
    if (item.kind === "message" && item.role === "user") {
      turns.push({ id: item.id, user: item, parts: [] });
      continue;
    }
    let turn = turns[turns.length - 1];
    if (!turn) turns.push((turn = { id: item.id, parts: [] }));
    if (item.kind === "message") {
      turn.parts.push({ kind: "text", msg: item });
      continue;
    }
    const last = turn.parts[turn.parts.length - 1];
    if (last?.kind === "steps") last.items.push(item);
    else turn.parts.push({ kind: "steps", id: item.id, items: [item] });
  }
  return turns;
}

function DecisionIcon({ decision, className }: { decision: Decision; className?: string }) {
  if (decision === "allowed") return <CheckCircle2Icon className={cn("size-4 shrink-0 text-emerald-600", className)} />;
  if (decision === "blocked") return <XCircleIcon className={cn("text-destructive size-4 shrink-0", className)} />;
  return <AlertCircleIcon className={cn("text-muted-foreground size-4 shrink-0", className)} />;
}

/** What an order tool returns: shown as a receipt under the step. */
type PlacedOrder = { id: string; symbol: string; side: string; notional?: string; qty?: string; status: string };

function OrderReceipt({ o }: { o: PlacedOrder }) {
  return (
    <div className="bg-background flex items-center gap-3 rounded-lg border px-3 py-2">
      <SymbolAvatar symbol={o.symbol} className="size-7" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">
          <span className={cn("uppercase", o.side === "sell" ? "text-red-600" : "text-emerald-600")}>{o.side}</span> {o.symbol} ·{" "}
          {o.notional ? usd(Number(o.notional)) : `${Number(o.qty)} units`}
        </p>
        <p className="text-muted-foreground truncate font-mono text-[11px]">Order {o.id.slice(0, 8)}</p>
      </div>
      <OrderStatus status={o.status} />
    </div>
  );
}

function Step({ e }: { e: ActionEvent }) {
  const input = summarizeInput(e);
  const order = e.decision === "allowed" && ORDER_TOOLS.has(e.tool) ? (e.output as PlacedOrder) : undefined;
  return (
    <li className="space-y-1.5">
      <div className="flex items-center gap-2 text-sm">
        <DecisionIcon decision={e.decision} />
        <span className="font-medium">{toolLabel(e.tool)}</span>
        {input && <span className="text-muted-foreground truncate font-mono text-xs">{input}</span>}
        <span className="text-muted-foreground ms-auto shrink-0 text-xs tabular-nums">{shortTime(e.ts)}</span>
      </div>
      <div className="ps-6">
        {e.decision === "blocked" ? (
          <p className="border-destructive/30 bg-destructive/5 text-destructive rounded-lg border px-3 py-2 text-xs">
            <span className="font-semibold">
              Blocked by {e.ruleId} · {e.ruleTitle}.
            </span>{" "}
            {e.reason}
          </p>
        ) : e.decision === "error" ? (
          <p className="text-muted-foreground text-xs">{e.reason}</p>
        ) : order ? (
          <OrderReceipt o={order} />
        ) : (
          <p className="text-muted-foreground truncate text-xs">{summarizeOutput(e)}</p>
        )}
      </div>
    </li>
  );
}

/** A run of tool calls. Open while the agent works, and afterwards whenever it holds an order or a blocked call. */
function Steps({ items, live }: { items: ActionItem[]; live: boolean }) {
  const [toggled, setToggled] = useState<boolean>();
  const blocked = items.filter((i) => i.event.decision === "blocked").length;
  const notable = items.some((i) => i.event.decision !== "allowed" || ORDER_TOOLS.has(i.event.tool));
  const open = toggled ?? (live || notable);
  return (
    <Collapsible open={open} onOpenChange={setToggled} className="bg-muted/40 rounded-xl border">
      <CollapsibleTrigger className="group/steps text-muted-foreground hover:text-foreground flex w-full items-center gap-2 px-3 py-2 text-xs font-medium">
        <ChevronRightIcon className="size-3.5 transition-transform group-data-[state=open]/steps:rotate-90" />
        {live ? "Working" : `Used ${items.length} ${items.length === 1 ? "tool" : "tools"}`}
        {blocked > 0 && (
          <Badge variant="destructive" className="ms-1">
            {blocked} blocked
          </Badge>
        )}
        {!open && <span className="truncate font-normal">· {items.map((i) => toolLabel(i.event.tool)).join(", ")}</span>}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ol className="space-y-3 border-t px-3 py-3">
          {items.map(({ event }) => (
            <Step key={event.id} e={event} />
          ))}
        </ol>
      </CollapsibleContent>
    </Collapsible>
  );
}

function CopyReply({ text }: { text: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied");
    } catch {
      toast.error("Could not copy");
    }
  };
  return (
    <MessageActions className="-ms-2">
      <MessageAction tooltip="Copy">
        <Button variant="ghost" size="icon" className="size-7 rounded-full" onClick={copy}>
          <CopyIcon className="size-3.5" />
        </Button>
      </MessageAction>
    </MessageActions>
  );
}

function TurnView({ turn, live, status }: { turn: Turn; live: boolean; status: string }) {
  const last = turn.parts[turn.parts.length - 1];
  // Waiting on the model or a tool: nothing new to read yet.
  const waiting = live && (!last || last.kind === "steps" || !last.msg.content);
  const reply = turn.parts
    .flatMap((p) => (p.kind === "text" && p.msg.content ? [p.msg.content] : []))
    .join("\n\n");
  const hasAgent = waiting || turn.parts.some((p) => p.kind === "steps" || p.msg.content);
  // A run of steps is live until the agent says something after it.
  const stepsLive = (i: number) => live && turn.parts.slice(i + 1).every((p) => p.kind === "text" && !p.msg.content);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      {turn.user && (
        <Message className="justify-end">
          <div className="bg-muted max-w-[85%] rounded-2xl rounded-br-md px-4 py-2.5 text-sm whitespace-pre-wrap">{turn.user.content}</div>
        </Message>
      )}
      {hasAgent && (
        <Message className="items-start">
          <Logo className="me-0 size-7" />
          <div className="min-w-0 flex-1 space-y-4 pt-1">
            {turn.parts.map((p, i) =>
              p.kind === "steps" ? (
                <Steps key={p.id} items={p.items} live={stepsLive(i)} />
              ) : p.msg.content ? (
                <Markdown key={p.msg.id} className="chat-md">
                  {p.msg.content}
                </Markdown>
              ) : null
            )}
            {waiting && <PromptLoader variant="text-shimmer" size="sm" text={`${status || "Thinking"}…`} />}
            {!live && reply && <CopyReply text={reply} />}
          </div>
        </Message>
      )}
    </div>
  );
}

// ---------- the composer and the first screen ----------

function Composer({ large }: { large?: boolean }) {
  const { send, running, stop } = useKosh(useShallow((s) => ({ send: s.send, running: s.running, stop: s.stop })));
  const model = useKosh((s) => s.connectors.find((c) => c.id === "model"));
  const [value, setValue] = useState("");
  const submit = () => {
    const t = value.trim();
    if (!t || running) return;
    setValue("");
    void send(t);
  };
  return (
    <PromptInput value={value} onValueChange={setValue} onSubmit={submit} className={cn("w-full overflow-hidden p-0", large && "shadow-sm")}>
      <PromptInputTextarea
        placeholder="Ask Kosh to scan the market, size a trade or check your portfolio…"
        className={cn("px-4 pt-3.5", large ? "min-h-[76px]" : "min-h-[52px]")}
      />
      <PromptInputActions className="justify-between gap-2 px-3 pt-1 pb-3">
        {model ? (
          <Badge variant="outline" className="text-muted-foreground gap-1.5 font-normal">
            <SparklesIcon className="size-3" />
            {model.detail.replace("OpenRouter · ", "")}
          </Badge>
        ) : (
          <span />
        )}
        <PromptInputAction tooltip={running ? "Stop" : "Send"}>
          {running ? (
            <Button variant="outline" size="icon" className="size-8 rounded-full" onClick={stop} aria-label="Stop">
              <SquareIcon className="fill-current" />
            </Button>
          ) : (
            <Button size="icon" className="size-8 rounded-full" onClick={submit} disabled={!value.trim()} aria-label="Send">
              <ArrowUpIcon />
            </Button>
          )}
        </PromptInputAction>
      </PromptInputActions>
    </PromptInput>
  );
}

/** Each job card previews what it would do with the account as it stands, so the first screen already says something. */
function useStarterPreviews(): Partial<Record<(typeof STARTERS)[number]["id"], string>> {
  const { broker, pipeline, rules } = useKosh(useShallow((s) => ({ broker: s.broker, pipeline: s.pipeline, rules: s.rules })));
  const a = broker?.account;
  const positions = broker?.positions?.length ?? 0;
  const enabled = rules.filter((r) => r.enabled).length;
  return {
    scan: pipeline && `Last scan ${shortTime(pipeline.finishedAt)} · ${pipeline.us.filter((c) => c.eligible).length} of ${pipeline.us.length} eligible`,
    invest: a && pipeline?.allocation.length ? `${usd(a.cash * 0.1)} across ${pipeline.allocation.map((x) => x.symbol).join(", ")}` : undefined,
    portfolio: a && `${positions} ${positions === 1 ? "position" : "positions"} · ${usd(a.portfolioValue)} equity`,
    rules: rules.length ? `${enabled} of ${rules.length} rules switched on` : undefined
  };
}

/** The first screen: what Kosh is, the composer, and the main jobs. Once the chat starts the composer moves to the bottom. */
function Welcome() {
  const send = useKosh((s) => s.send);
  const previews = useStarterPreviews();
  return (
    <div className="flex h-full flex-col items-center overflow-y-auto px-4 py-10">
      <div className="my-auto w-full max-w-2xl space-y-8">
        <div className="space-y-3 text-center">
          <Logo className="mx-auto size-10" />
          <h2 className="font-display text-2xl tracking-tight text-balance lg:text-3xl">What should Kosh do?</h2>
          <p className="text-muted-foreground mx-auto max-w-lg text-sm text-balance">
            It scans the market, sizes trades and places orders on your Alpaca account. Every order is checked against your rules first.
          </p>
        </div>

        <Composer large />

        <div className="grid gap-3 sm:grid-cols-2">
          {STARTERS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => send(s.prompt)}
              className="group bg-card hover:bg-muted/50 flex items-center gap-3 rounded-xl border p-3.5 text-start shadow-xs transition-colors">
              <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", s.tone)}>
                <s.icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{s.title}</span>
                <span className="text-muted-foreground block truncate text-xs">{previews[s.id] ?? s.blurb}</span>
              </span>
              <ArrowRightIcon className="text-muted-foreground size-4 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="text-muted-foreground text-xs">Or try</span>
          {EXAMPLES.map((e) => (
            <Suggestion key={e} size="sm" className="text-muted-foreground hover:text-foreground h-7 px-3 text-xs font-normal" onClick={() => send(e)}>
              {e}
            </Suggestion>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------- the context panel: what the agent is working with ----------

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-3 px-4 py-4">
      <div className="flex items-center justify-between">
        <h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function AccountContext() {
  const { broker, pipeline, rules, running, send } = useKosh(
    useShallow((s) => ({ broker: s.broker, pipeline: s.pipeline, rules: s.rules, running: s.running, send: s.send }))
  );
  const market = useKosh((s) => s.connectors.find((c) => c.id === "market"));
  const a = broker?.account;
  const tranche = a ? a.cash * 0.1 : undefined;
  const enabled = rules.filter((r) => r.enabled);

  return (
    <div className="divide-y">
      <Section
        title="Account"
        action={broker && !broker.error && <Badge variant={broker.paper === false ? "warning" : "info"}>{broker.paper === false ? "Live" : "Paper"}</Badge>}>
        {!broker ? (
          <Skeleton className="h-16" />
        ) : broker.error ? (
          <p className="text-destructive text-xs">{broker.error}</p>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-muted-foreground text-xs">Equity</p>
                <p className="font-display text-xl tabular-nums">{a ? usd(a.portfolioValue) : "—"}</p>
              </div>
              <div>
                <p className="text-muted-foreground text-xs">Cash</p>
                <p className="font-display text-xl tabular-nums">{a ? usd(a.cash) : "—"}</p>
              </div>
            </div>
            <p className="text-muted-foreground flex items-center gap-2 text-xs">
              {market && <StatusDot tone={market.connected ? "ok" : "warn"} />}
              {market ? `${market.label} · ${market.detail}` : "Checking the market clock…"}
            </p>
            <p className="text-muted-foreground text-xs">
              {broker.positions?.length ? `${broker.positions.length} positions held` : "No positions yet"}
            </p>
          </div>
        )}
      </Section>

      <Section
        title="Suggested allocation"
        action={
          <Link href="/pipeline" className="text-muted-foreground hover:text-foreground text-xs">
            Pipeline
          </Link>
        }>
        {!pipeline ? (
          <Skeleton className="h-20" />
        ) : pipeline.allocation.length === 0 ? (
          <p className="text-muted-foreground text-xs">Nothing passed your rules on the last scan.</p>
        ) : (
          <div className="space-y-3">
            <ul className="space-y-2.5">
              {pipeline.allocation.map((x) => (
                <li key={x.symbol} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{x.symbol}</span>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {x.pct}%{tranche !== undefined && ` · ${usd((tranche * x.pct) / 100)}`}
                    </span>
                  </div>
                  <Progress value={x.pct} className="h-1.5" />
                </li>
              ))}
            </ul>
            <Button size="sm" variant="outline" className="w-full" disabled={running} onClick={() => send(INVEST_PROMPT)}>
              Invest 10% of cash <ArrowRightIcon />
            </Button>
          </div>
        )}
      </Section>

      <Section
        title="Rules in force"
        action={
          <Link href="/rules" className="text-muted-foreground hover:text-foreground text-xs">
            Edit
          </Link>
        }>
        {rules.length === 0 ? (
          <Skeleton className="h-20" />
        ) : enabled.length === 0 ? (
          <p className="text-muted-foreground text-xs">Every rule is off: orders go straight to the broker.</p>
        ) : (
          <ul className="space-y-2">
            {enabled.map((r) => (
              <li key={r.id} className="flex items-center gap-2 text-sm">
                <Badge variant={r.source === "custom" ? "info" : "outline"} className="shrink-0">
                  {r.source === "custom" ? "Yours" : r.id}
                </Badge>
                <span className="truncate">{r.title}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

function LogEntry({ e }: { e: ActionEvent }) {
  const input = summarizeInput(e);
  const result = e.decision === "allowed" ? summarizeOutput(e) : e.reason;
  return (
    <li className="flex gap-3 px-4 py-3">
      <DecisionIcon decision={e.decision} className="mt-0.5" />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{toolLabel(e.tool)}</span>
          <DecisionBadge decision={e.decision} />
        </div>
        <p className="text-muted-foreground text-xs tabular-nums">
          {shortTime(e.ts)}
          {input && <span className="text-foreground ms-2 font-mono">{input}</span>}
        </p>
        {e.ruleId && (
          <p className="text-destructive text-xs">
            {e.ruleId} · {e.ruleTitle}
          </p>
        )}
        {result && <p className="text-muted-foreground line-clamp-3 text-xs">{result}</p>}
      </div>
    </li>
  );
}

function ContextPanel() {
  const timeline = useKosh((s) => s.timeline);
  const events = useMemo(
    () =>
      timeline
        .filter((t): t is ActionItem => t.kind === "action")
        .map((t) => t.event)
        .reverse(),
    [timeline]
  );
  return (
    <Tabs defaultValue="account" className="flex h-full min-h-0 flex-col gap-0">
      <div className="flex h-14 shrink-0 items-center border-b px-4">
        <TabsList className="w-full">
          <TabsTrigger value="account">Account</TabsTrigger>
          <TabsTrigger value="activity">
            Activity
            {events.length > 0 && <span className="text-muted-foreground tabular-nums">{events.length}</span>}
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="account" className="min-h-0 flex-1">
        <ScrollArea className="h-full">
          <AccountContext />
        </ScrollArea>
      </TabsContent>
      <TabsContent value="activity" className="min-h-0 flex-1">
        {events.length ? (
          <ScrollArea className="h-full">
            <ul className="divide-y">
              {events.map((e) => (
                <LogEntry key={e.id} e={e} />
              ))}
            </ul>
          </ScrollArea>
        ) : (
          <EmptyState icon={BotIcon} title="No calls yet" className="h-full">
            Each tool call the agent makes in this chat shows up here with its rule check and result.
          </EmptyState>
        )}
      </TabsContent>
    </Tabs>
  );
}

// ---------- the page ----------

export function AgentView() {
  const { timeline, running, status, clear, loadBroker, loadPipeline, loadRules } = useKosh(
    useShallow((s) => ({
      timeline: s.timeline,
      running: s.running,
      status: s.status,
      clear: s.clear,
      loadBroker: s.loadBroker,
      loadPipeline: s.loadPipeline,
      loadRules: s.loadRules
    }))
  );
  const turns = useMemo(() => toTurns(timeline), [timeline]);
  const empty = timeline.length === 0;
  const containerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // The context panel shows the account, the latest scan and the rules the agent works with.
  useEffect(() => {
    void loadBroker();
    if (!useKosh.getState().pipeline) void loadPipeline();
    void loadRules();
  }, [loadBroker, loadPipeline, loadRules]);

  return (
    <div className="bg-background flex h-(--content-full-height) min-h-[560px] overflow-hidden rounded-xl border">
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-14 shrink-0 items-center gap-3 border-b px-4">
          <h1 className="text-sm font-semibold">Trading agent</h1>
          <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <StatusDot tone={running ? "warn" : "ok"} />
            {running ? "Working" : "Ready"}
          </span>
          <div className="ms-auto flex items-center gap-1">
            {!empty && (
              <Button variant="ghost" size="sm" onClick={clear} disabled={running}>
                <PlusIcon /> New chat
              </Button>
            )}
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="xl:hidden" aria-label="Account and activity">
                  <PanelRightIcon />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[340px] gap-0 p-0 sm:max-w-[340px]">
                <SheetTitle className="sr-only">Account and activity</SheetTitle>
                <ContextPanel />
              </SheetContent>
            </Sheet>
          </div>
        </div>

        <div className="relative min-h-0 flex-1">
          {empty ? (
            <Welcome />
          ) : (
            <>
              <ChatContainer ref={containerRef} scrollToRef={bottomRef} className="h-full space-y-8 px-4 py-6">
                {turns.map((t, i) => (
                  <TurnView key={t.id} turn={t} live={running && i === turns.length - 1} status={status} />
                ))}
              </ChatContainer>
              <div className="absolute right-4 bottom-3">
                <PromptScrollButton containerRef={containerRef} scrollRef={bottomRef} className="shadow-sm" />
              </div>
            </>
          )}
        </div>
        {!empty && (
          <div className="shrink-0 px-4 pb-3">
            <div className="mx-auto w-full max-w-3xl space-y-2">
              <Composer />
              <p className="text-muted-foreground text-center text-[11px]">Orders go to your Alpaca account. Each one is checked against your rules first.</p>
            </div>
          </div>
        )}
      </section>

      <aside className="hidden w-[340px] shrink-0 border-s xl:flex xl:flex-col">
        <ContextPanel />
      </aside>
    </div>
  );
}
