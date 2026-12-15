"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { MoonIcon, SunIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { KoshMark } from "./logo";
import { useKosh } from "./store";

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/pipeline", label: "Pipeline" },
  { href: "/agent", label: "Agent" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/rules", label: "Rules" },
  { href: "/activity", label: "Activity" },
];

function Dot({ on, warn }: { on: boolean; warn?: boolean }) {
  return <span className={cn("size-1.5 shrink-0 rounded-full", on ? "bg-gain" : warn ? "bg-warn" : "bg-muted-foreground/50")} />;
}

/** Market clock and broker status; opens to every connection the app depends on. */
function Status() {
  const { connectors, loadConnectors } = useKosh();
  useEffect(() => {
    loadConnectors();
    const t = setInterval(loadConnectors, 60_000);
    return () => clearInterval(t);
  }, [loadConnectors]);

  const market = connectors.find((c) => c.id === "market");
  const alpaca = connectors.find((c) => c.id === "alpaca");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="hover:bg-muted flex h-8 items-center gap-3 rounded-md border px-2.5 font-mono text-[11px] tracking-wide uppercase transition-colors">
          {connectors.length === 0 ? (
            <span className="text-muted-foreground">Connecting…</span>
          ) : (
            <>
              {market && (
                <span className="hidden items-center gap-1.5 sm:flex">
                  <Dot on={market.connected} warn={!market.connected} />
                  {market.label}
                </span>
              )}
              {alpaca && (
                <span className="flex items-center gap-1.5">
                  <Dot on={alpaca.connected} />
                  {alpaca.label}
                </span>
              )}
            </>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <p className="eyebrow border-b px-3 py-2">Connections</p>
        <ul className="divide-y">
          {connectors.map((c) => (
            <li key={c.id} className="flex items-start gap-2.5 px-3 py-2.5">
              <span className="pt-1.5">
                <Dot on={c.connected} warn={c.id === "market" && !c.connected} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{c.label}</span>
                <span className="text-muted-foreground block truncate text-xs">{c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button variant="ghost" size="icon-sm" aria-label="Toggle theme" onClick={() => setTheme(resolvedTheme === "light" ? "dark" : "light")}>
      <SunIcon className="hidden dark:block" />
      <MoonIcon className="dark:hidden" />
    </Button>
  );
}

export function TopBar() {
  const pathname = usePathname();
  const running = useKosh((s) => s.running);
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  const links = NAV.map((n) => (
    <Link
      key={n.href}
      href={n.href}
      className={cn(
        "relative flex h-full shrink-0 items-center px-3 text-sm transition-colors",
        active(n.href) ? "text-foreground font-medium" : "text-muted-foreground hover:text-foreground"
      )}>
      {n.label}
      {n.href === "/agent" && running && <span className="bg-primary ml-1.5 size-1.5 animate-pulse rounded-full" />}
      {active(n.href) && <span className="bg-primary absolute inset-x-3 -bottom-px h-0.5" />}
    </Link>
  ));

  return (
    <header className="bg-background/90 sticky top-0 z-40 border-b backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-6 px-4 lg:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <KoshMark className="text-foreground size-7" />
          <span className="text-[15px] font-semibold tracking-tight">Kosh</span>
        </Link>
        <nav className="hidden h-full items-stretch md:flex">{links}</nav>
        <div className="ml-auto flex items-center gap-2">
          <Status />
          <ThemeToggle />
        </div>
      </div>
      <nav className="flex h-10 items-stretch overflow-x-auto border-t px-1 [scrollbar-width:none] md:hidden">{links}</nav>
    </header>
  );
}
