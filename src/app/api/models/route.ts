import { guard, readJson } from "@/lib/guard";
import { listModels } from "@/lib/ai";
import { ProviderRequestSchema } from "@/lib/ai/requestSchema";
import { isLang, tr, type Lang } from "@/lib/i18n";

export const runtime = "nodejs";

/** لغة الرسائل: من الطلب (lang) أو هيدر x-lang، والافتراضي عربي */
function langOf(req: Request, body: unknown): Lang {
  const v = (body as { lang?: unknown } | null)?.lang;
  return isLang(v) ? v : req.headers.get("x-lang") === "en" ? "en" : "ar";
}

export async function POST(req: Request) {
  const blocked = guard(req, { name: "models", perMinute: 20, maxBytes: 8000 });
  if (blocked) return blocked;
  const body = await readJson(req, 8000).catch(() => null);
  const lang = langOf(req, body);
  const parsed = ProviderRequestSchema.safeParse(body?.provider);
  if (!parsed.success) return Response.json({ error: tr(lang, "بيانات غير صالحة", "Invalid data") }, { status: 400 });
  try {
    const models = await listModels(parsed.data, lang);
    return Response.json({ models });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}
