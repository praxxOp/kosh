import { getPipeline } from "@/lib/kosh/pipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The last run (re-run when older than 10 minutes). */
export async function GET() {
  return Response.json(await getPipeline());
}

/** Run the pipeline now. */
export async function POST() {
  return Response.json(await getPipeline(true));
}
