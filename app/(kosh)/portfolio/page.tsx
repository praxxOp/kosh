import type { Metadata } from "next";
import { PortfolioView } from "@/components/kosh/portfolio-view";

export const metadata: Metadata = { title: "Portfolio" };

export default function Page() {
  return <PortfolioView />;
}
