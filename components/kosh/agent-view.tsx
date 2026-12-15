"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, ChevronRight, Plus, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Markdown } from "@/components/ui/custom/prompt/markdown";
import { cn } from "@/lib/utils";
import { ENGINE_LABELS, shortTime, summarizeInput, summarizeOutput, toolLabel } from "@/lib/kosh/labels";
import type { ActionEvent } from "@/lib/kosh/types";
import { useKosh, type ActionItem, type ChatMsg } from "./store";
import { DecisionTag, Empty, Tag } from "./ui";

export const STARTERS: { title: string; prompt: string }[] = [
  { title: "Scan the market", prompt: "Run the pipeline and tell me which instruments look best right now, and why." },
  { title: "Invest a tranche", prompt: "Invest 10% of my cash across the pipeline's suggested allocation." },
  { title: "Portfolio check", prompt: "What do I hold right now, and how is each position doing?" },
  { title: "A specific order", prompt: "Buy $2,000 of SGOV." },
  { title: "Test a rule", prompt: "Put $5,000 into Bitcoin." },
  { title: "Explain the rules", prompt: "Which of my trading rules would apply to a $25,000 order of TQQQ?" },
];

type Block = { kind: "message"; item: ChatMsg } | { kind: "steps"; id: string; items: ActionItem[] };

/** Consecutive tool calls fold into one block, so the transcript reads as prose with the work shown in between. */
function toBlocks(timeline: (ChatMsg | ActionItem)[]): Block[] {
  const blocks: Block[] = [];
  for (const item of timeline) {
    if (item.kind === "message") {
      blocks.push({ kind: "message", item });
      continue;
    }
    const last = blocks[blocks.length - 1];
    if (last && last.kind === "steps") last.items.push(item);
    else blocks.push({ kind: "steps", id: item.id, items: [item] });
  }
  return blocks;
}

function StepGlyph({ decision }: { decision: string }) {
  return (
    <span
      className={cn(
        "size-1.5 shrink-0 rounded-full",
        decision === "allowed" ? "bg-gain" : decision === "blocked" ? "bg-loss" : "bg-muted-foreground"
      )}
    />
  );
}

function Steps({ items, live }: { items: ActionItem[]; live: boolean }) {
  const [open, setOpen] = useState(true);
  const blocked = items.filter((i) => i.event.decision === "blocked").length;
  return (
    <div className="border-l-primary/40 ml-1 border-l-2 py-0.5 pl-4">
      <button type="button" onClick={() => setOpen((v) => !v)} className="text-muted-foreground hover:text-foreground flex items-center gap-1.5 font-mono text-[11px] tracking-wide uppercase">
        <ChevronRight className={cn("size-3 transition-transform", open && "rotate-90")} />
        {live ? "Working" : `${items.length} ${items.length === 1 ? "step" : "steps"}`}
        {blocked > 0 && <span className="text-loss">· {blocked} blocked</span>}
        {live && <span className="bg-primary size-1.5 animate-pulse rounded-full" />}
      </button>
      {open && (
        <ul className="mt-1.5 space-y-1">
          {items.map(({ event: e }) => (
            <li key={e.id} className="flex items-baseline gap-2 text-[13px]">
              <StepGlyph decision={e.decision} />
              <span className={e.decision === "blocked" ? "text-foreground" : "text-muted-foreground"}>{toolLabel(e.tool)}</span>
              {summarizeInput(e) && <span className="text-muted-foreground/80 truncate font-mono text-xs">{summarizeInput(e)}</span>}
              {e.decision === "blocked" && e.ruleId && <span className="text-loss font-mono text-xs">{e.ruleId}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Transcript() {
  const { timeline, running } = useKosh();
  const blocks = useMemo(() => toBlocks(timeline), [timeline]);
  const bottomRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [timeline, running]);

  return (
    <div className="space-y-6 px-4 py-6 sm:px-6">
      {blocks.map((block, i) => {
        if (block.kind === "steps") return <Steps key={block.id} items={block.items} live={running && i === blocks.length - 1} />;
        const m = block.item;
        if (m.role === "user")
          return (
            <div key={m.id} className="flex gap-3">
              <span className="text-primary pt-0.5 font-mono text-sm">›</span>
              <p className="min-w-0 flex-1 text-[15px] font-medium whitespace-pre-wrap">{m.content}</p>
            </div>
          );
        if (!m.content && !m.streaming) return blocks.length - 1 === i && !running ? <p key={m.id} className="text-muted-foreground pl-6 text-sm">(no reply)</p> : null;
        return (
          <div key={m.id} className="pl-6">
            {m.content ? (
              <Markdown className="kosh-md space-y-3 text-[14.5px] leading-relaxed">{m.content}</Markdown>
            ) : (
              <span className="text-muted-foreground font-mono text-xs">thinking…</span>
            )}
          </div>
        );
      })}
      <div ref={bottomRef} />
    </div>
  );
}

function Composer({ onStarter }: { onStarter?: boolean }) {
  const { send, running, stop } = useKosh();
  const [value, setValue] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 44), 160)}px`;
  }, [value]);

  const submit = () => {
    const t = value.trim();
    if (!t || running) return;
    setValue("");
    void send(t);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="border-t p-3 sm:p-4">
      <div className="bg-background focus-within:border-primary/60 rounded-md border transition-colors">
        <textarea
          ref={ref}
          value={value}
          autoFocus={onStarter}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          placeholder="Tell Kosh what to do: scan the market, place an order, check the portfolio…"
          className="placeholder:text-muted-foreground block w-full resize-none bg-transparent px-3 pt-3 text-sm outline-none"
        />
        <div className="flex items-center justify-between gap-2 px-2 pt-1 pb-2">
          <span className="text-muted-foreground hidden pl-1 font-mono text-[11px] sm:block">Enter to send · Shift+Enter for a new line</span>
          {running ? (
            <Button size="sm" variant="outline" className="ml-auto" onClick={stop}>
              <Square className="fill-current" /> Stop
            </Button>
          ) : (
            <Button size="sm" className="ml-auto" onClick={submit} disabled={!value.trim()}>
              Send <ArrowUp />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function LogEntry({ e }: { e: ActionEvent }) {
  const result = e.decision === "allowed" ? summarizeOutput(e) : e.reason;
  return (
    <li className="space-y-1 px-4 py-3">
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground font-mono text-[11px] tabular-nums">{shortTime(e.ts)}</span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{toolLabel(e.tool)}</span>
        <DecisionTag decision={e.decision} />
      </div>
      {summarizeInput(e) && <p className="font-mono text-xs">{summarizeInput(e)}</p>}
      {e.ruleId && (
        <p className="text-loss text-xs">
          {e.ruleId} · {e.ruleTitle}
        </p>
      )}
      {result && <p className="text-muted-foreground line-clamp-3 text-xs">{result}</p>}
    </li>
  );
}

export function AgentView() {
  const { timeline, running, status, engine, clear, send } = useKosh();
  const connectors = useKosh((s) => s.connectors);
  const model = connectors.find((c) => c.id === "model")?.detail.replace("OpenRouter · ", "");
  const events = timeline.filter((t): t is ActionItem => t.kind === "action").map((t) => t.event).reverse();
  const blocked = events.filter((e) => e.decision === "blocked").length;
  const empty = timeline.length === 0;

  return (
    <div className="grid gap-6 lg:h-[calc(100vh-10.5rem)] lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="bg-card flex min-h-[70vh] min-w-0 flex-col rounded-md border lg:min-h-0">
        <header className="flex min-h-11 items-center gap-3 border-b px-4 py-2">
          <h1 className="eyebrow">Agent</h1>
          {model && <Tag>{model}</Tag>}
          <Tag tone="accent">Rules: {ENGINE_LABELS[engine]}</Tag>
          {status && <span className="text-muted-foreground truncate text-xs">{status}</span>}
          <Button variant="ghost" size="sm" className="ml-auto" onClick={clear} disabled={running || empty}>
            <Plus /> New chat
          </Button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {empty ? (
            <div className="bg-dot-grid flex h-full flex-col justify-center px-4 py-10 sm:px-8">
              <div className="mx-auto w-full max-w-2xl space-y-6">
                <div className="space-y-2">
                  <p className="text-primary font-mono text-[11px] font-medium tracking-[0.14em] uppercase">Trading agent</p>
                  <h2 className="text-2xl font-semibold tracking-tight">What should Kosh do?</h2>
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    Kosh reads the pipeline, checks your Alpaca account and places orders. Every order is checked against your rules before it reaches the broker; you can watch each call on the right.
                  </p>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {STARTERS.map((s) => (
                    <button
                      key={s.title}
                      type="button"
                      onClick={() => send(s.prompt)}
                      className="bg-background hover:border-primary/50 group rounded-md border px-3.5 py-3 text-left transition-colors">
                      <span className="text-muted-foreground group-hover:text-primary block font-mono text-[11px] tracking-wide uppercase">{s.title}</span>
                      <span className="mt-1 block text-sm">{s.prompt}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl">
              <Transcript />
            </div>
          )}
        </div>

        <Composer onStarter={empty} />
      </section>

      <aside className="bg-card flex min-h-80 min-w-0 flex-col rounded-md border lg:min-h-0">
        <header className="flex min-h-11 items-center justify-between gap-3 border-b px-4 py-2">
          <h2 className="eyebrow">Execution log</h2>
          {events.length > 0 && (
            <span className="text-muted-foreground font-mono text-xs">
              {events.length} calls{blocked ? ` · ${blocked} blocked` : ""}
            </span>
          )}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {events.length ? (
            <ul className="divide-y">
              {events.map((e) => (
                <LogEntry key={e.id} e={e} />
              ))}
            </ul>
          ) : (
            <Empty title="No calls yet">Each tool call the agent makes shows up here with the rule check and the result.</Empty>
          )}
        </div>
      </aside>
    </div>
  );
}
