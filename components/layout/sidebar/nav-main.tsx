"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BotIcon,
  HistoryIcon,
  LayoutDashboardIcon,
  ShieldCheckIcon,
  WalletIcon,
  WorkflowIcon,
  type LucideIcon
} from "lucide-react";

import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem
} from "@/components/ui/sidebar";
import { useKosh } from "@/components/kosh/store";

type NavGroup = {
  title: string;
  items: { title: string; href: string; icon: LucideIcon }[];
};

export const navItems: NavGroup[] = [
  {
    title: "Trading",
    items: [
      { title: "Overview", href: "/", icon: LayoutDashboardIcon },
      { title: "Pipeline", href: "/pipeline", icon: WorkflowIcon },
      { title: "Agent", href: "/agent", icon: BotIcon },
      { title: "Portfolio", href: "/portfolio", icon: WalletIcon }
    ]
  },
  {
    title: "Controls",
    items: [
      { title: "Rules", href: "/rules", icon: ShieldCheckIcon },
      { title: "Activity", href: "/activity", icon: HistoryIcon }
    ]
  }
];

export function NavMain() {
  const pathname = usePathname();
  const running = useKosh((s) => s.running);
  const customRules = useKosh((s) => s.rules.filter((r) => r.source === "custom").length);

  return (
    <>
      {navItems.map((nav) => (
        <SidebarGroup key={nav.title}>
          <SidebarGroupLabel>{nav.title}</SidebarGroupLabel>
          <SidebarGroupContent className="flex flex-col gap-2">
            <SidebarMenu>
              {nav.items.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton isActive={pathname === item.href} tooltip={item.title} asChild>
                    <Link href={item.href}>
                      <item.icon />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                  {item.href === "/agent" && running && (
                    <SidebarMenuBadge className="border border-green-400 text-green-600 peer-hover/menu-button:text-green-600">
                      Live
                    </SidebarMenuBadge>
                  )}
                  {item.href === "/rules" && customRules > 0 && (
                    <SidebarMenuBadge className="peer-hover/menu-button:text-foreground">
                      +{customRules}
                    </SidebarMenuBadge>
                  )}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ))}
    </>
  );
}
