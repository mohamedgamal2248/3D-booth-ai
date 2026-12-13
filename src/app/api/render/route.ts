import { z } from "zod";
import { guard, readJson } from "@/lib/guard";
import { BOOTH_TYPES, STYLES } from "@/lib/schema";
import { RENDER_MOODS, renderPhotoreal, renderPrompt } from "@/lib/ai/image";
import { isLang, tr } from "@/lib/i18n";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX = 4_000_000; // حد Vercel للطلب 4.5 MB

const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const Body = z.object({
  image: z.string().max(MAX),
  mood: z.enum(RENDER_MOODS).default("hall"),
  apiKey: z.string().max(400).optional(),
  lang: z.string().optional(),
  booth: z.object({
    companyName: z.string().max(80),
    industry: z.string().max(80).default(""),
    eventName: z.string().max(120).default(""),
    boothType: z.enum(BOOTH_TYPES),
    style: z.enum(STYLES),
    width: z.number().min(1).max(40),
    depth: z.number().min(1).max(40),
    height: z.number().min(1).max(12),
    colors: z.object({ primary: Hex, secondary: Hex, accent: Hex }),
  }),
});

export async function POST(req: Request) {
  const blocked = guard(req, { name: "render", perMinute: 6, maxBytes: MAX + 4000 });
  if (blocked) return blocked;
  const raw = await readJson(req, MAX + 4000).catch(() => null);
  const lang = isLang(raw?.lang) ? raw.lang : "ar";
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return Response.json({ error: tr(lang, "بيانات غير صالحة", "Invalid request") }, { status: 400 });
  const b = parsed.data;
  // النصوص اللي داخلة البرومبت: من غير أسطر جديدة أو علامات غريبة
  const clean = (s: string) => s.replace(/[\r\n"`<>]/g, " ").trim();
  try {
    const image = await renderPhotoreal({
      imageDataUrl: b.image,
      apiKey: b.apiKey?.trim() || undefined,
      lang,
      prompt: renderPrompt({ ...b.booth, companyName: clean(b.booth.companyName), industry: clean(b.booth.industry), eventName: clean(b.booth.eventName) }, b.mood),
    });
    return Response.json({ image });
  } catch (e) {
    const msg = e instanceof Error ? (e.name === "TimeoutError" ? tr(lang, "نموذج الصور اتأخر في الرد، جرّب تاني", "The image model timed out, please try again") : e.message) : String(e);
    return Response.json({ error: msg }, { status: 502 });
  }
}
