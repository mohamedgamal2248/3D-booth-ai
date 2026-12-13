import { tr } from "./i18n";

/**
 * حماية بسيطة للـ API بدون خدمات خارجية:
 * - حد لعدد الطلبات لكل IP (في الذاكرة، لكل نسخة سيرفر)
 * - حد لحجم الطلب
 * ده مش بديل عن Rate limit موزّع، لكنه بيقلل إساءة استخدام مفاتيح السيرفر.
 */
const buckets = new Map<string, { n: number; reset: number }>();

function clientIp(req: Request) {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || req.headers.get("x-real-ip") || "local";
}

export function guard(req: Request, opts: { name: string; perMinute: number; maxBytes: number }): Response | null {
  const lang = req.headers.get("x-lang") === "en" ? "en" : "ar";
  const len = Number(req.headers.get("content-length") || 0);
  if (len > opts.maxBytes) return Response.json({ error: tr(lang, "الطلب كبير جداً", "Request is too large") }, { status: 413 });
  const now = Date.now();
  const key = `${opts.name}:${clientIp(req)}`;
  const b = buckets.get(key);
  if (!b || b.reset < now) buckets.set(key, { n: 1, reset: now + 60_000 });
  else if (++b.n > opts.perMinute) {
    return Response.json({ error: tr(lang, "طلبات كتير ورا بعض، استنى دقيقة وجرّب تاني", "Too many requests, please wait a minute and try again") }, { status: 429, headers: { "Retry-After": String(Math.ceil((b.reset - now) / 1000)) } });
  }
  if (buckets.size > 5000) for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
  return null;
}

/** قراءة JSON بحد أقصى للحجم (حتى لو content-length مش موجود) */
export async function readJson(req: Request, maxBytes: number): Promise<Record<string, unknown> | null> {
  const text = await req.text();
  if (text.length > maxBytes) throw new Error("too-large");
  return JSON.parse(text);
}
