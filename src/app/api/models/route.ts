import { guard, readJson } from "@/lib/guard";
import { listModels } from "@/lib/ai";
import { ProviderRequestSchema } from "@/lib/ai/requestSchema";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const blocked = guard(req, { name: "models", perMinute: 20, maxBytes: 8000 });
  if (blocked) return blocked;
  const body = await readJson(req, 8000).catch(() => null);
  const parsed = ProviderRequestSchema.safeParse(body?.provider);
  if (!parsed.success) return Response.json({ error: "بيانات غير صالحة" }, { status: 400 });
  try {
    const models = await listModels(parsed.data);
    return Response.json({ models });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}
