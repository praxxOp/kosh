import type { Metadata } from "next";
import { RulesView } from "@/components/kosh/rules-view";

export const metadata: Metadata = { title: "Rules" };

export default function Page() {
  return <RulesView />;
}
