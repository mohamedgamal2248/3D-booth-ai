import { guard, readJson } from "@/lib/guard";
import { chat } from "@/lib/ai";
import { applyPatch } from "@/lib/ai/chatPrompt";
import { ProviderRequestSchema } from "@/lib/ai/requestSchema";
import { BoothInputSchema } from "@/lib/schema";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 120;

const Schema = z.object({
  brief: BoothInputSchema,
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string().max(8000),
        images: z.array(z.string().max(6_000_000)).max(4).optional(),
      }),
    )
    .min(1)
    .max(40),
  provider: ProviderRequestSchema,
});

export async function POST(req: Request) {
  const blocked = guard(req, { name: "chat", perMinute: 30, maxBytes: 9000000 });
  if (blocked) return blocked;
  const body = await readJson(req, 9000000).catch(() => null);
  const parsed = Schema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "بيانات غير صالحة" }, { status: 400 });
  const { brief, messages, provider } = parsed.data;
  // الصور في آخر رسالة بس عشان حجم الطلب
  const turns = messages.map((m, i) => (i === messages.length - 1 ? m : { ...m, images: undefined }));
  try {
    const res = await chat(turns, brief, provider);
    const applied = applyPatch(brief, res.patch);
    return Response.json({ reply: res.reply, brief: applied.brief, changed: applied.changed, model: res.model });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}
