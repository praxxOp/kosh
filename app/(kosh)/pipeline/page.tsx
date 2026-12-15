import type { Metadata } from "next";
import { PipelineView } from "@/components/kosh/pipeline-view";

export const metadata: Metadata = { title: "Pipeline" };

export default function Page() {
  return <PipelineView />;
}
