"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { Separator } from "@/components/ui/separator";
import MarketStatus from "@/components/layout/header/market-status";
import ThemeSwitch from "@/components/layout/header/theme-switch";
import { ThemeCustomizerPanel } from "@/components/theme-customizer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useSidebar } from "@/components/ui/sidebar";
import { useKosh } from "@/components/kosh/store";

export function SiteHeader() {
  const { toggleSidebar, open } = useSidebar();
  const model = useKosh((s) => s.connectors.find((c) => c.id === "model"));
  const live = useKosh((s) => s.connectors.find((c) => c.id === "alpaca")?.label === "Alpaca LIVE");

  return (
    <header className="bg-background/40 sticky top-0 z-50 flex h-(--header-height) shrink-0 items-center gap-2 border-b backdrop-blur-md transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height) md:rounded-tl-xl md:rounded-tr-xl">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2">
        <Button onClick={toggleSidebar} size="icon" variant="ghost">
          {open ? <PanelLeftClose /> : <PanelLeftOpen />}
        </Button>
        <MarketStatus />

        <div className="ml-auto flex items-center gap-2">
          {model && (
            <Badge variant="outline" className="hidden lg:inline-flex">
              {model.detail.replace("OpenRouter · ", "")}
            </Badge>
          )}
          <ThemeSwitch />
          <ThemeCustomizerPanel />
          <Separator
            orientation="vertical"
            className="mx-2 data-[orientation=vertical]:h-4 data-[orientation=vertical]:self-center"
          />
          {live ? <Badge variant="warning">Live trading</Badge> : <Badge variant="info">Paper trading</Badge>}
        </div>
      </div>
    </header>
  );
}
