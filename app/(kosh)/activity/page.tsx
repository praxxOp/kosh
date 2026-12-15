import type { Metadata } from "next";
import { ActivityView } from "@/components/kosh/activity-view";

export const metadata: Metadata = { title: "Activity" };

export default function Page() {
  return <ActivityView />;
}
