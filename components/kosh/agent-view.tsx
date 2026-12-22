"use client";

import { useMemo, useRef, useState } from "react";
import { AlertCircleIcon, ArrowUpIcon, BotIcon, CheckCircle2Icon, ChevronRightIcon, ListChecksIcon, PlusIcon, SquareIcon, XCircleIcon } from "lucide-react";
import { useShallow } from "zustand/react/shallow";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ChatContainer } from "@/components/ui/custom/prompt/chat-container";
import { Input as PromptInput, PromptInputAction, PromptInputActions, PromptInputTextarea } from "@/components/ui/custom/prompt/input";
import { PromptLoader } from "@/components/ui/custom/prompt/loader";
import { Markdown } from "@/components/ui/custom/prompt/markdown";
import { Message, MessageContent } from "@/components/ui/custom/prompt/message";
import { PromptScrollButton } from "@/components/ui/custom/prompt/scroll-button";
import { Suggestion } from "@/components/ui/custom/prompt/suggestion";
import Logo from "@/components/layout/logo";
import { cn } from "@/lib/utils";
import { shortTime, summarizeInput, summarizeOutput, toolLabel } from "@/lib/kosh/labels";
import type { ActionEvent, Decision } from "@/lib/kosh/types";
import { useKosh, type ActionItem, type ChatMsg } from "./store";
import { STARTERS } from "./prompts";
import { DecisionBadge, EmptyState, PageHeader } from "./ui";

type Block = { kind: "message"; item: ChatMsg } | { kind: "steps"; id: string; items: ActionItem[] };

/** Consecutive tool calls fold into one block, so the transcript reads as replies with the work shown in between. */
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

function DecisionIcon({ decision, className }: { decision: Decision; className?: string }) {
  if (decision === "allowed") return <CheckCircle2Icon className={cn("size-4 text-emerald-600", className)} />;
  if (decision === "blocked") return <XCircleIcon className={cn("size-4 text-red-600", className)} />;
  return <AlertCircleIcon className={cn("text-muted-foreground size-4", className)} />;
}

function AssistantAvatar() {
  return <Logo className="me-0 size-8" />;
}

function Steps({ items, live }: { items: ActionItem[]; live: boolean }) {
  const blocked = items.filter((i) => i.event.decision === "blocked").length;
  return (
    <Message className="justify-start">
      <div className="w-8 shrink-0" />
      <Collapsible defaultOpen className="bg-background w-full max-w-[85%] rounded-lg border sm:max-w-[75%]">
        <CollapsibleTrigger className="group/steps text-muted-foreground hover:text-foreground flex w-full items-center gap-2 px-3 py-2 text-xs font-medium">
          <ChevronRightIcon className="size-3.5 transition-transform group-data-[state=open]/steps:rotate-90" />
          <ListChecksIcon className="size-3.5" />
          {live ? "Working…" : `${items.length} ${items.length === 1 ? "step" : "steps"}`}
          {blocked > 0 && (
            <Badge variant="destructive" className="ms-1">
              {blocked} blocked
            </Badge>
          )}
          {live && <PromptLoader variant="pulse-dot" size="sm" className="ms-auto" />}
        </CollapsibleTrigger>
        <CollapsibleContent>
          <ul className="space-y-1.5 border-t px-3 py-2.5">
            {items.map(({ event: e }) => {
              const input = summarizeInput(e);
              return (
                <li key={e.id} className="flex items-center gap-2 text-sm">
                  <DecisionIcon decision={e.decision} />
                  <span className={cn(e.decision === "blocked" ? "font-medium" : "text-muted-foreground")}>{toolLabel(e.tool)}</span>
                  {input && <span className="text-muted-foreground truncate font-mono text-xs">{input}</span>}
                  {e.decision === "blocked" && e.ruleId && (
                    <Badge variant="destructive" className="ms-auto">
                      {e.ruleId}
                    </Badge>
                  )}
                </li>
              );
            })}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </Message>
  );
}

function Transcript({ containerRef, bottomRef }: { containerRef: React.RefObject<HTMLDivElement | null>; bottomRef: React.RefObject<HTMLDivElement | null> }) {
  const { timeline, running, status } = useKosh(useShallow((s) => ({ timeline: s.timeline, running: s.running, status: s.status })));
  const blocks = useMemo(() => toBlocks(timeline), [timeline]);
  const last = timeline[timeline.length - 1];
  const thinking = running && last?.kind === "message" && last.role === "assistant" && !last.content;

  return (
    <ChatContainer ref={containerRef} scrollToRef={bottomRef} className="h-full space-y-5 p-4 lg:p-6">
      {blocks.map((block, i) => {
        if (block.kind === "steps") return <Steps key={block.id} items={block.items} live={running && i === blocks.length - 1} />;
        const m = block.item;
        if (m.role === "user")
          return (
            <Message key={m.id} className="justify-end">
              <MessageContent className="bg-primary text-primary-foreground max-w-[85%] px-4 py-2.5 whitespace-pre-wrap sm:max-w-[75%]">{m.content}</MessageContent>
            </Message>
          );
        if (!m.content) return null;
        return (
          <Message key={m.id} className="justify-start">
            <AssistantAvatar />
            <div className="bg-muted text-foreground max-w-[85%] rounded-lg border px-4 py-3 sm:max-w-[75%]">
              <Markdown className="chat-md">{m.content}</Markdown>
            </div>
          </Message>
        );
      })}
      {thinking && (
        <Message className="items-center justify-start">
          <AssistantAvatar />
          <PromptLoader variant="typing" />
          {status && <span className="text-muted-foreground text-xs">{status}</span>}
        </Message>
      )}
    </ChatContainer>
  );
}

function Composer({ className }: { className?: string }) {
  const { send, running, stop } = useKosh(useShallow((s) => ({ send: s.send, running: s.running, stop: s.stop })));
  const [value, setValue] = useState("");
  const submit = () => {
    const t = value.trim();
    if (!t || running) return;
    setValue("");
    void send(t);
  };
  return (
    <PromptInput value={value} onValueChange={setValue} onSubmit={submit} className={cn("w-full", className)}>
      <PromptInputTextarea placeholder="Tell Kosh what to do: scan the market, place an order, check the portfolio…" />
      <PromptInputActions className="flex items-center justify-between gap-2 pt-2">
        <span className="text-muted-foreground ps-2 text-xs">Enter to send · Shift + Enter for a new line</span>
        <PromptInputAction tooltip={running ? "Stop" : "Send"}>
          {running ? (
            <Button variant="outline" size="icon" className="size-8 rounded-full" onClick={stop}>
              <SquareIcon className="fill-current" />
            </Button>
          ) : (
            <Button size="icon" className="size-8 rounded-full" onClick={submit} disabled={!value.trim()}>
              <ArrowUpIcon />
            </Button>
          )}
        </PromptInputAction>
      </PromptInputActions>
    </PromptInput>
  );
}

function LogEntry({ e }: { e: ActionEvent }) {
  const input = summarizeInput(e);
  const result = e.decision === "allowed" ? summarizeOutput(e) : e.reason;
  return (
    <li className="flex gap-3 px-4 py-3">
      <DecisionIcon decision={e.decision} className="mt-0.5 shrink-0" />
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
          <p className="text-xs text-red-600">
            {e.ruleId} · {e.ruleTitle}
          </p>
        )}
        {result && <p className="text-muted-foreground line-clamp-3 text-xs">{result}</p>}
      </div>
    </li>
  );
}

export function AgentView() {
  const { timeline, running, clear, send } = useKosh(useShallow((s) => ({ timeline: s.timeline, running: s.running, clear: s.clear, send: s.send })));
  const events = timeline.filter((t): t is ActionItem => t.kind === "action").map((t) => t.event).reverse();
  const blocked = events.filter((e) => e.decision === "blocked").length;
  const empty = timeline.length === 0;
  const containerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Trading agent"
        description="Kosh reads the pipeline, checks your Alpaca account and places orders. Every order is checked against your rules first."
        actions={
          <Button variant="outline" onClick={clear} disabled={running || empty}>
            <PlusIcon /> New chat
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="h-[calc(var(--content-full-height)-4.5rem)] min-h-[560px]">
          <CardContent className="relative flex min-h-0 flex-col p-0">
            {empty ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
                <div className="space-y-2 text-center">
                  <Logo className="mx-auto size-12" />
                  <h2 className="font-display text-2xl tracking-tight">What should Kosh do?</h2>
                  <p className="text-muted-foreground mx-auto max-w-md text-sm">Scan the market, size a tranche, or place an order. You&apos;ll see each step and every rule check as it happens.</p>
                </div>
                <Composer className="max-w-2xl" />
                <div className="flex max-w-2xl flex-wrap justify-center gap-2">
                  {STARTERS.map((s) => (
                    <Suggestion key={s.title} size="sm" onClick={() => send(s.prompt)}>
                      {s.title}
                    </Suggestion>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="min-h-0 flex-1">
                  <Transcript containerRef={containerRef} bottomRef={bottomRef} />
                </div>
                <div className="absolute right-4 bottom-28">
                  <PromptScrollButton containerRef={containerRef} scrollRef={bottomRef} className="shadow-sm" />
                </div>
                <div className="border-t p-3">
                  <Composer />
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="xl:h-[calc(var(--content-full-height)-4.5rem)]">
          <CardHeader>
            <CardTitle>Execution log</CardTitle>
            <CardDescription>{events.length ? `${events.length} calls${blocked ? ` · ${blocked} blocked` : ""}` : "Every tool call, as it happens"}</CardDescription>
          </CardHeader>
          <CardContent className="min-h-0 p-0">
            {events.length ? (
              <ScrollArea className="h-full max-h-[60vh] xl:max-h-none">
                <ul className="divide-y">
                  {events.map((e) => (
                    <LogEntry key={e.id} e={e} />
                  ))}
                </ul>
              </ScrollArea>
            ) : (
              <EmptyState icon={BotIcon} title="No calls yet" className="h-full">
                Each tool call the agent makes shows up here with its rule check and result.
              </EmptyState>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
