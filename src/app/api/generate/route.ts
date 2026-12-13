import { guard, readJson } from "@/lib/guard";
import { generateBooth, serverKeys } from "@/lib/ai";
import { ProviderRequestSchema } from "@/lib/ai/requestSchema";
import type { ProviderOptions } from "@/lib/ai/types";
import { BoothInputSchema } from "@/lib/schema";
import { z } from "zod";
import { isLang, tr, type Lang } from "@/lib/i18n";

export const runtime = "nodejs";
export const maxDuration = 300;

const RequestSchema = z.object({
  input: BoothInputSchema,
  provider: ProviderRequestSchema,
});

/** لغة الرسائل: من الطلب (lang) أو هيدر x-lang، والافتراضي عربي */
function langOf(req: Request, body: unknown): Lang {
  const v = (body as { lang?: unknown } | null)?.lang;
  return isLang(v) ? v : req.headers.get("x-lang") === "en" ? "en" : "ar";
}

/** يرجع NDJSON: سطور status أثناء التوليد ثم سطر result أو error */
export async function POST(req: Request) {
  const blocked = guard(req, { name: "generate", perMinute: 12, maxBytes: 300000 });
  if (blocked) return blocked;
  let body: unknown;
  try {
    body = await readJson(req, 300000);
  } catch {
    return Response.json({ error: tr(req.headers.get("x-lang") === "en" ? "en" : "ar", "طلب غير صالح", "Invalid request") }, { status: 400 });
  }
  const lang = langOf(req, body);
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: tr(lang, "بيانات غير صالحة", "Invalid data"), issues: parsed.error.issues.slice(0, 10) }, { status: 400 });
  }
  // لغة النصوص الناتجة: من input.lang، ولو الطلب فيه lang صريح بيغلبه
  const input = isLang((body as { lang?: unknown } | null)?.lang) ? { ...parsed.data.input, lang } : parsed.data.input;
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
