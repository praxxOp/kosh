import React from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ThemeProvider } from "next-themes";
import NextTopLoader from "nextjs-toploader";
import { DM_Sans } from "next/font/google";
import { cn } from "@/lib/utils";
import { fontVariables } from "@/lib/fonts";

import "./globals.css";

import { ActiveThemeProvider } from "@/components/active-theme";
import { DEFAULT_THEME, type ThemeType } from "@/lib/themes";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: { default: "Kosh", template: "%s · Kosh" },
  description: "An AI trading agent with a live market-data pipeline, Alpaca execution and rules you set."
};

export default async function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  // The theme customizer's choices live in cookies so the first paint already uses them.
  const cookieStore = await cookies();
  const themeSettings = Object.fromEntries(
    (Object.keys(DEFAULT_THEME) as (keyof ThemeType)[]).map((key) => [
      key,
      cookieStore.get(`theme_${key.replace(/([A-Z])/g, "_$1").toLowerCase()}`)?.value ?? DEFAULT_THEME[key]
    ])
  ) as ThemeType;

  const bodyAttributes = Object.fromEntries(
    Object.entries(themeSettings)
      .filter(([, value]) => value)
      .map(([key, value]) => [`data-theme-${key.replace(/([A-Z])/g, "-$1").toLowerCase()}`, value])
  );

  return (
    <html lang="en" suppressHydrationWarning className={cn("font-sans", dmSans.variable)}>
      <body
        suppressHydrationWarning
        className={cn("bg-background group/layout font-sans", fontVariables)}
        {...bodyAttributes}>
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
          <ActiveThemeProvider initialTheme={themeSettings}>
            <TooltipProvider>
              {children}
              <Toaster position="top-center" richColors />
              <NextTopLoader color="var(--primary)" showSpinner={false} height={2} shadow={false} />
            </TooltipProvider>
          </ActiveThemeProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
