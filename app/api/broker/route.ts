import { getAccount, getClock, getOrders, getPositions } from "@/lib/kosh/tools/alpaca";
import type { BrokerSnapshot } from "@/lib/kosh/types";

export const dynamic = "force-dynamic";

const snapshot = (s: BrokerSnapshot) => Response.json(s);

export async function GET() {
  if (!process.env.ALPACA_API_KEY) return snapshot({ error: "Alpaca keys are not set. Add ALPACA_API_KEY and ALPACA_SECRET_KEY to .env.local." });
  try {
    const [account, positions, orders, clock] = await Promise.all([getAccount(), getPositions(), getOrders("all"), getClock()]);
    return snapshot({ paper: process.env.ALPACA_PAPER !== "false", account, positions, orders, clock });
  } catch (e) {
    return snapshot({ error: (e as Error).message });
  }
}
