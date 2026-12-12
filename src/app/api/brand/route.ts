import { guard, readJson } from "@/lib/guard";
import { z } from "zod";
import { inlineCss, parseBrandHtml, pickBrandColors } from "@/lib/brand";
import { assertPublicUrl } from "@/lib/netguard";
import { isSafeImageDataUrl } from "@/lib/safeImage";

export const runtime = "nodejs";
export const maxDuration = 30;

const Body = z.object({ url: z.string().trim().min(3).max(500) });

/** fetch بحد أقصى للحجم والوقت، وكل redirect بيتفحص من جديد */
async function safeFetch(url: string, maxBytes: number, accept: string): Promise<{ body: Uint8Array; type: string; finalUrl: string }> {
  let current = new URL(url);
  for (let hop = 0; hop < 4; hop++) {
    await assertPublicUrl(current);
    const res = await fetch(current, {
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; BoothAI-BrandImport/1.0)", Accept: accept, "Accept-Language": "ar,en;q=0.8" },
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new Error("تحويل غير صالح");
      current = new URL(loc, current);
      continue;
    }
    if (!res.ok || !res.body) throw new Error(`الموقع رجّع ${res.status}`);
    const len = Number(res.headers.get("content-length") || 0);
    if (len > maxBytes) throw new Error("الملف كبير جداً");
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        break;
      }
      chunks.push(value);
    }
    const body = new Uint8Array(Math.min(total, maxBytes));
    let off = 0;
    for (const c of chunks) {
      body.set(c.subarray(0, body.length - off), off);
      off += c.byteLength;
      if (off >= body.length) break;
    }
    return { body, type: (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase(), finalUrl: current.href };
  }
  throw new Error("تحويلات كتير");
}

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml", "image/x-icon", "image/vnd.microsoft.icon"];

async function fetchLogo(candidates: string[]): Promise<string | null> {
  for (const c of candidates.slice(0, 5)) {
    try {
      if (c.startsWith("data:")) {
        // صورة مضمّنة في الصفحة: نقبلها بس لو base64 صريح بنوع صورة معروف
        if (!isSafeImageDataUrl(c, 1_400_000)) continue;
        if (c.startsWith("data:image/svg+xml") && /<script|\son\w+\s*=|javascript:|<foreignObject/i.test(Buffer.from(c.split(",")[1], "base64").toString())) continue;
        return c;
      }
      const { body, type } = await safeFetch(c, 1_000_000, "image/*");
      let mime = IMAGE_TYPES.includes(type) ? type : /\.svg(\?|$)/i.test(c) ? "image/svg+xml" : /\.png(\?|$)/i.test(c) ? "image/png" : "";
      if (!mime || body.length < 100) continue;
      // الأيقونات ICO ما بتترسمش على Canvas في كل المتصفحات: نتخطاها لو فيه بديل
      if (mime.includes("icon") && candidates.indexOf(c) < candidates.length - 1) continue;
      if (mime === "image/svg+xml") {
        const svg = new TextDecoder().decode(body);
        // منع السكربتات داخل SVG
        if (/<script|\son\w+\s*=|javascript:|<foreignObject/i.test(svg)) continue;
        mime = "image/svg+xml";
      }
      return `data:${mime};base64,${Buffer.from(body).toString("base64")}`;
    } catch {
      /* نجرب اللي بعده */
    }
  }
  return null;
}

export async function POST(req: Request) {
  const blocked = guard(req, { name: "brand", perMinute: 20, maxBytes: 4000 });
  if (blocked) return blocked;
  const parsed = Body.safeParse(await readJson(req, 4000).catch(() => null));
  if (!parsed.success) return Response.json({ error: "اكتب رابط موقع صحيح" }, { status: 400 });
  let raw = parsed.data.url;
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  try {
    const page = await safeFetch(raw, 2_000_000, "text/html,application/xhtml+xml");
    if (page.type && !page.type.includes("html")) throw new Error("الرابط مش صفحة ويب");
    const html = new TextDecoder().decode(page.body);
    const guess = parseBrandHtml(html, page.finalUrl);

    let css = inlineCss(html);
    const sheets = await Promise.allSettled(guess.stylesheets.map((s) => safeFetch(s, 600_000, "text/css")));
    for (const s of sheets) if (s.status === "fulfilled") css += "\n" + new TextDecoder().decode(s.value.body);
    const colors = pickBrandColors(css, guess.themeColor);
    const logo = await fetchLogo(guess.logoCandidates);

    return Response.json({
      url: page.finalUrl.slice(0, 500),
      companyName: guess.companyName,
      tagline: guess.tagline,
      colors,
      logo: isSafeImageDataUrl(logo, 1_400_000) ? logo : null,
    });
  } catch (err) {
    const msg = err instanceof Error ? (err.name === "TimeoutError" ? "الموقع اتأخر في الرد" : err.message) : String(err);
    return Response.json({ error: msg }, { status: 422 });
  }
}
