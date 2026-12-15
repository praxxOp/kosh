import { getAccount, getClock, getOrders, getPositions } from "@/lib/kosh/tools/alpaca";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!process.env.ALPACA_API_KEY) return Response.json({ error: "Alpaca keys are not set. Add ALPACA_API_KEY and ALPACA_SECRET_KEY to .env.local." });
  try {
    const [account, positions, orders, clock] = await Promise.all([getAccount(), getPositions(), getOrders("all"), getClock()]);
    return Response.json({ paper: process.env.ALPACA_PAPER !== "false", account, positions, orders, clock });
  } catch (e) {
    return Response.json({ error: (e as Error).message });
  }
}
