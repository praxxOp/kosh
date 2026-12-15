import React from "react";
import type { Metadata } from "next";
import { IBM_Plex_Mono, Space_Grotesk } from "next/font/google";
import { ThemeProvider } from "next-themes";
import NextTopLoader from "nextjs-toploader";
import { cn } from "@/lib/utils";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

import "./globals.css";

const sans = Space_Grotesk({ subsets: ["latin"], variable: "--font-kosh-sans" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-mono" });

export const metadata: Metadata = {
  title: { default: "Kosh", template: "%s · Kosh" },
  description: "An AI trading agent with a live market-data pipeline, Alpaca execution and rules you set.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={cn(sans.variable, plexMono.variable)}>
      <body suppressHydrationWarning className="bg-background font-sans">
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} disableTransitionOnChange>
          <TooltipProvider>
            {children}
            <Toaster position="bottom-right" />
            <NextTopLoader color="var(--primary)" showSpinner={false} height={2} shadow={false} />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
