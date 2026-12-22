/**
 * Turn an async generator of JSON-serialisable events into a Server-Sent Events response.
 * The generator only advances as the client reads, and a client that disconnects (the Stop button)
 * ends it, so the agent stops instead of carrying on with nobody listening.
 */
export function sseResponse<T>(gen: AsyncGenerator<T>): Response {
  const enc = new TextEncoder();
  const frame = (e: unknown) => enc.encode(`data: ${JSON.stringify(e)}\n\n`);
  // A cancel can land while gen.next() is still running a step; its result then has nowhere to go.
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await gen.next();
        if (cancelled) return;
        if (done) controller.close();
        else controller.enqueue(frame(value));
      } catch (e) {
        if (cancelled) return;
        controller.enqueue(frame({ type: "error", message: (e as Error).message }));
        controller.close();
      }
    },
    async cancel() {
      cancelled = true;
      await gen.return(undefined);
    },
  });
  return new Response(stream, {
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive" },
  });
}
