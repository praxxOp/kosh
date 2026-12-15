import { getAccount, getClock } from "@/lib/kosh/tools/alpaca";
import { AgntidSession, agntidHealth } from "@/lib/kosh/gateway/agntid";
import { getStore, storeDegraded } from "@/lib/kosh/store";
import { MODEL } from "@/lib/kosh/agent";
import type { ConnectorStatus } from "@/lib/kosh/types";

export const dynamic = "force-dynamic";

const usd = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const et = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" }) + " ET";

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
          ? { id: "market", label: "Market open", connected: true, detail: `Closes ${et(c.nextClose)}` }
          : { id: "market", label: "Market closed", connected: false, detail: `Opens ${et(c.nextOpen)}` };
      } catch (e) {
        return { id: "market", label: "US market", connected: false, detail: (e as Error).message.slice(0, 80) };
      }
    })(),
  ]);
  const store = getStore();
  const list: ConnectorStatus[] = [
    alpaca,
    market,
    { id: "model", label: "Model", connected: Boolean(process.env.OPENROUTER_API_KEY), detail: `OpenRouter · ${MODEL}` },
    storeDegraded()
      ? { id: "store", label: "Supabase unreachable", connected: false, detail: "Using the in-memory store; rules and activity reset on restart" }
      : { id: "store", label: store.kind === "supabase" ? "Supabase" : "In-memory store", connected: true, detail: store.kind === "supabase" ? "Rules and activity persist" : "Rules and activity reset on restart" },
  ];
  if (AgntidSession.isConfigured()) {
    const h = await agntidHealth();
    list.push({ id: "agntid", label: "AgntID", connected: h.reachable, detail: h.detail });
  }
  return Response.json(list);
}
