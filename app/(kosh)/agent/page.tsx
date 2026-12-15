import type { Metadata } from "next";
import { AgentView } from "@/components/kosh/agent-view";

export const metadata: Metadata = { title: "Agent" };

export default function Page() {
  return <AgentView />;
}
