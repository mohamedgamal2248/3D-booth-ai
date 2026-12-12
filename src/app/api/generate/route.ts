import { guard, readJson } from "@/lib/guard";
import { generateBooth, serverKeys } from "@/lib/ai";
import { ProviderRequestSchema } from "@/lib/ai/requestSchema";
import type { ProviderOptions } from "@/lib/ai/types";
import { BoothInputSchema } from "@/lib/schema";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 300;

const RequestSchema = z.object({
  input: BoothInputSchema,
  provider: ProviderRequestSchema,
});

/** يرجع NDJSON: سطور status أثناء التوليد ثم سطر result أو error */
export async function POST(req: Request) {
  const blocked = guard(req, { name: "generate", perMinute: 12, maxBytes: 300000 });
  if (blocked) return blocked;
  let body: unknown;
  try {
    body = await readJson(req, 300000);
  } catch {
    return Response.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "بيانات غير صالحة", issues: parsed.error.issues.slice(0, 10) }, { status: 400 });
  }
  const { input } = parsed.data;
  const opts: ProviderOptions = parsed.data.provider;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      const ping = setInterval(() => send({ type: "ping" }), 15000);
      try {
        const result = await generateBooth(input, opts, (message) => send({ type: "status", message }));
        send({ type: "result", result });
      } catch (err) {
        send({ type: "error", message: err instanceof Error ? err.message : String(err) });
      } finally {
        clearInterval(ping);
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export async function GET() {
  return Response.json(serverKeys());
}
