import { getAccount, getClock } from "@/lib/kosh/tools/alpaca";
import { getStore, localPersisted, storeDegraded } from "@/lib/kosh/store";
import { MODEL } from "@/lib/kosh/agent";
import { marketTime, usd } from "@/lib/kosh/labels";
import type { ConnectorStatus } from "@/lib/kosh/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const keys = Boolean(process.env.ALPACA_API_KEY);
  const [alpaca, market] = await Promise.all([
    (async (): Promise<ConnectorStatus> => {
      if (!keys) return { id: "alpaca", label: "Alpaca", connected: false, detail: "Keys not set" };
      try {
        const a = await getAccount();
        const paper = process.env.ALPACA_PAPER !== "false";
        return { id: "alpaca", label: paper ? "Alpaca paper" : "Alpaca LIVE", connected: true, detail: `Cash ${usd(a.cash)} · equity ${usd(a.portfolioValue)}` };
      } catch (e) {
        return { id: "alpaca", label: "Alpaca", connected: false, detail: (e as Error).message.slice(0, 80) };
      }
    })(),
    (async (): Promise<ConnectorStatus> => {
      if (!keys) return { id: "market", label: "US market", connected: false, detail: "Needs Alpaca keys" };
      try {
        const c = await getClock();
        return c.isOpen
          ? { id: "market", label: "Market open", connected: true, detail: `Closes ${marketTime(c.nextClose)}` }
          : { id: "market", label: "Market closed", connected: false, detail: `Opens ${marketTime(c.nextOpen)}` };
      } catch (e) {
        return { id: "market", label: "US market", connected: false, detail: (e as Error).message.slice(0, 80) };
      }
    })(),
  ]);
  const store = getStore();
  const local = localPersisted() ? "saved to .kosh/data.json" : "kept in memory until restart";
  const list: ConnectorStatus[] = [
    alpaca,
    market,
    { id: "model", label: "Model", connected: Boolean(process.env.OPENROUTER_API_KEY), detail: `OpenRouter · ${MODEL}` },
    storeDegraded()
      ? { id: "store", label: "Supabase unreachable", connected: false, detail: `Using the local store: rules and activity ${local}` }
      : store.kind === "supabase"
        ? { id: "store", label: "Supabase", connected: true, detail: "Rules and activity persist" }
        : { id: "store", label: "Local store", connected: true, detail: `Rules and activity ${local}` },
  ];
  return Response.json(list);
}
