"use client";

import * as React from "react";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { useIsTablet } from "@/hooks/use-mobile";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar
} from "@/components/ui/sidebar";
import { useThemeConfig } from "@/components/active-theme";
import { SidebarCollapsible, SidebarVariant } from "@/lib/themes";
import { NavMain } from "@/components/layout/sidebar/nav-main";
import Search from "@/components/layout/sidebar/search";
import { ScrollArea } from "@/components/ui/scroll-area";
import Logo from "@/components/layout/logo";
import { Card, CardContent, CardDescription, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useKosh } from "@/components/kosh/store";
import { StatusDot } from "@/components/kosh/ui";

/** The brokerage account the agent trades, at the foot of the sidebar. */
function AccountCard() {
  const alpaca = useKosh((s) => s.connectors.find((c) => c.id === "alpaca"));
  return (
    <Card className="overflow-hidden group-data-[collapsible=icon]:hidden">
      <CardContent className="space-y-3 p-3">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2">
            <StatusDot tone={!alpaca ? "idle" : alpaca.connected ? "ok" : "down"} />
            {alpaca?.label ?? "Alpaca"}
          </CardTitle>
          <CardDescription>
            {alpaca ? alpaca.detail : "Connecting to the broker…"}
          </CardDescription>
        </div>
        <Button className="w-full" size="sm" variant="outline" asChild>
          <Link href="/portfolio">View portfolio</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const pathname = usePathname();
  const { setOpen, setOpenMobile, isMobile } = useSidebar();
  const { theme } = useThemeConfig();
  const isTablet = useIsTablet();

  useEffect(() => {
    if (isMobile) setOpenMobile(false);
  }, [pathname]);

  const prevIsTablet = React.useRef(isTablet);
  useEffect(() => {
    // On mount, keep the state restored from the cookie; only react to
    // actual breakpoint changes afterwards.
    if (prevIsTablet.current !== isTablet) {
      prevIsTablet.current = isTablet;
      setOpen(!isTablet);
    }
  }, [isTablet]);

  return (
    <Sidebar
      collapsible={theme.sidebarCollapsible as SidebarCollapsible}
      variant={theme.sidebarVariant as SidebarVariant}
      {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              className="hover:text-foreground h-10 group-data-[collapsible=icon]:px-0!">
              <Link href="/">
                <Logo />
                <span className="text-foreground font-semibold">Kosh</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <Search />
      </SidebarHeader>
      <SidebarContent>
        <ScrollArea className="h-full [&>[data-slot=scroll-area-viewport]]:scroll-fade">
          <NavMain />
        </ScrollArea>
      </SidebarContent>
      <SidebarFooter>
        <AccountCard />
      </SidebarFooter>
    </Sidebar>
  );
}
