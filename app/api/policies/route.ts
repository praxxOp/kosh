import { z } from "zod";
import { getStore } from "@/lib/kosh/store";
import { BUILT_IN_IDS } from "@/lib/kosh/policy/rules";

export const dynamic = "force-dynamic";

const Rule = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().default(""),
  category: z.enum(["money", "access"]),
  enabled: z.boolean().default(true),
  params: z.record(z.string(), z.unknown()).default({}),
  source: z.enum(["board", "custom"]).default("custom"),
});

const body = (req: Request): Promise<unknown> => req.json().catch(() => undefined);

export async function GET() {
  return Response.json(await getStore().listRules());
}

export async function PUT(req: Request) {
  const parsed = Rule.safeParse(await body(req));
  if (!parsed.success) return new Response(parsed.error.message, { status: 400 });
  await getStore().upsertRule(parsed.data);
  return Response.json(await getStore().listRules());
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return new Response("id required", { status: 400 });
  if (BUILT_IN_IDS.has(id)) return new Response("Built-in rules can be switched off, not deleted.", { status: 400 });
  await getStore().deleteRule(id);
  return Response.json(await getStore().listRules());
}

export async function POST(req: Request) {
  const { action } = ((await body(req)) ?? {}) as { action?: string };
  if (action === "reset") {
    await getStore().resetRules();
    return Response.json(await getStore().listRules());
  }
  return new Response("unknown action", { status: 400 });
}
