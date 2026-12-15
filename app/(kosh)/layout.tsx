import React from "react";
import { TopBar } from "@/components/kosh/top-bar";

export default function KoshLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex min-h-screen flex-col">
      <TopBar />
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 lg:px-6 lg:py-8">{children}</main>
      <footer className="text-muted-foreground mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2 border-t px-4 py-4 font-mono text-[11px] tracking-wide uppercase lg:px-6">
        <span>Kosh · AI trading agent</span>
        <span>Paper trading on Alpaca · Built at the AgntID Hackathon, Bengaluru 2026</span>
      </footer>
    </div>
  );
}
