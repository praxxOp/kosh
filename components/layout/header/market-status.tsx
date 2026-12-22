"use client";

import { useEffect } from "react";
import { ChevronsUpDownIcon } from "lucide-react";
import { useShallow } from "zustand/react/shallow";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useKosh } from "@/components/kosh/store";
import { StatusDot, type StatusTone } from "@/components/kosh/ui";
import type { ConnectorStatus } from "@/lib/kosh/types";

/** A closed market is a normal state, not a fault, so it shows amber rather than red. */
const tone = (c: ConnectorStatus): StatusTone => (c.connected ? "ok" : c.id === "market" ? "warn" : "down");

/** US market clock and every connection Kosh depends on. */
export default function MarketStatus() {
  const { connectors, loadConnectors } = useKosh(
    useShallow((s) => ({ connectors: s.connectors, loadConnectors: s.loadConnectors }))
  );

  useEffect(() => {
    void loadConnectors();
    const t = setInterval(loadConnectors, 60_000);
    return () => clearInterval(t);
  }, [loadConnectors]);

  const market = connectors.find((c) => c.id === "market");

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          {market ? (
            <>
              <StatusDot tone={tone(market)} />
              <span>{market.label}</span>
              <span className="text-muted-foreground hidden md:inline">· {market.detail}</span>
            </>
          ) : (
            <span className="text-muted-foreground">Connecting…</span>
          )}
          <ChevronsUpDownIcon className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <div className="border-b px-4 py-3">
          <p className="text-sm font-medium">Connections</p>
          <p className="text-muted-foreground text-xs">What Kosh is talking to right now</p>
        </div>
        <ul className="divide-y">
          {connectors.map((c) => (
            <li key={c.id} className="flex items-start gap-3 px-4 py-3">
              <span className="pt-1.5">
                <StatusDot tone={tone(c)} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{c.label}</span>
                <span className="text-muted-foreground block text-xs">{c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
