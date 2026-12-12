import { generateBooth } from "@/lib/ai";
import type { ProviderOptions } from "@/lib/ai/types";
import { BoothInputSchema } from "@/lib/schema";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 300;

const RequestSchema = z.object({
  input: BoothInputSchema,
  provider: z
    .object({
      provider: z.enum(["auto", "claude", "meta", "rules"]).default("auto"),
      apiKey: z.string().max(400).optional(),
      model: z.string().max(100).optional(),
      baseUrl: z.string().url().max(300).optional().or(z.literal("")),
    })
    .default({ provider: "auto" }),
});

/** يرجع NDJSON: سطور status أثناء التوليد ثم سطر result أو error */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "طلب غير صالح" }, { status: 400 });
  }
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "بيانات غير صالحة", issues: parsed.error.issues.slice(0, 10) }, { status: 400 });
  }
  const { input } = parsed.data;
  const p = parsed.data.provider;
  const opts: ProviderOptions = {
    provider: p.provider,
    apiKey: p.apiKey?.trim() || undefined,
    model: p.model?.trim() || undefined,
    baseUrl: p.baseUrl?.trim() || undefined,
  };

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
  return Response.json({
    claude: Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN),
    meta: Boolean(process.env.META_API_KEY),
  });
}
