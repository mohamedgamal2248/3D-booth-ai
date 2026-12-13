import { presetFor } from "./providers";
import { tr, type Lang } from "../i18n";
import type { BoothInput } from "../schema";

/** نموذج الصور ثابت: Meta Muse Image */
export const IMAGE_MODEL = "muse-image-1.0";

export const RENDER_MOODS = ["hall", "evening", "closeup"] as const;
export type RenderMood = (typeof RENDER_MOODS)[number];

const BOOTH_TYPE_EN: Record<BoothInput["boothType"], string> = {
  inline: "inline booth (open on the front only)",
  corner: "corner booth (open on two sides)",
  peninsula: "peninsula booth (open on three sides)",
  island: "island booth (open on all four sides)",
};

/** البرومبت بالإنجليزي دايماً (النموذج أدق بالإنجليزي) */
export function renderPrompt(input: Pick<BoothInput, "companyName" | "industry" | "boothType" | "style" | "width" | "depth" | "height" | "colors" | "eventName">, mood: RenderMood) {
  const scene = {
    hall: "inside a busy, modern international exhibition hall during the day, bright even lighting, a few visitors walking in the aisles",
    evening: "inside an exhibition hall at an evening opening event, dramatic warm spotlights on the booth, ambient dimmer hall lighting, elegant atmosphere",
    closeup: "eye-level view from the visitor aisle a few meters in front of the booth, shallow depth of field, crisp detail on materials and graphics",
  }[mood];
  return [
    "Turn this 3D design render of an exhibition booth into a high-end, photorealistic architectural photograph.",
    "Keep EXACTLY the same booth: identical layout, element positions, shapes, proportions, colors, screens, furniture, graphics and logos. Do not add, remove or move booth elements, and do not invent new text.",
    `Booth: ${input.width} m wide x ${input.depth} m deep, max height ${input.height} m, ${BOOTH_TYPE_EN[input.boothType]}, ${input.style} style, for "${input.companyName}"${input.industry ? ` (${input.industry})` : ""}.`,
    `Brand colors: ${input.colors.primary}, ${input.colors.secondary}, ${input.colors.accent}.`,
    `Setting: ${scene}${input.eventName ? `, at ${input.eventName}` : ""}.`,
    "Realistic materials (painted wood, tension fabric graphics, carpet, LED lighting), natural reflections and soft shadows, professional camera, 24mm lens, sharp focus, no CGI look, no watermark.",
  ].join(" ");
}

export interface RenderOptions {
  imageDataUrl: string;
  prompt: string;
  apiKey?: string;
  lang?: Lang;
}

/** يحوّل صورة التصميم لصورة واقعية عن طريق images/edits */
export async function renderPhotoreal(o: RenderOptions): Promise<string> {
  const lang = o.lang;
  const apiKey = o.apiKey || process.env.META_API_KEY || "";
  if (!apiKey) throw new Error(tr(lang, "مفتاح Meta (Muse) غير موجود — ضيفه من الإعدادات عشان الصور الواقعية", "Meta (Muse) API key is missing — add it in Settings to create realistic renders"));
  // الرابط ثابت من السيرفر (مش من المستخدم) عشان المفتاح ما يروحش لمكان تاني
  const base = (process.env.META_BASE_URL || presetFor("meta").baseUrl).replace(/\/+$/, "");
  const m = o.imageDataUrl.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!m) throw new Error(tr(lang, "صورة التصميم غير صالحة", "Invalid design image"));
  const bytes = Buffer.from(m[2], "base64");

  for (let attempt = 0; attempt < 3; attempt++) {
    const form = new FormData();
    form.append("model", IMAGE_MODEL);
    form.append("prompt", o.prompt);
    form.append("image", new Blob([bytes], { type: `image/${m[1]}` }), `booth.${m[1] === "png" ? "png" : "jpg"}`);
    const res = await fetch(`${base}/images/edits`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      redirect: "error",
      signal: AbortSignal.timeout(110_000),
    });
    const text = await res.text();
    if (res.ok) {
      let j: { data?: { b64_json?: string }[]; output_format?: string };
      try {
        j = JSON.parse(text);
      } catch {
        throw new Error(tr(lang, "رد غير متوقع من نموذج الصور", "Unexpected response from the image model"));
      }
      const b64 = j.data?.[0]?.b64_json;
      const fmt = (j.output_format || "webp").toLowerCase();
      if (!b64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || !["webp", "png", "jpeg", "jpg"].includes(fmt)) throw new Error(tr(lang, "نموذج الصور مارجّعش صورة", "The image model returned no image"));
      return `data:image/${fmt === "jpg" ? "jpeg" : fmt};base64,${b64}`;
    }
    if ([429, 500, 502, 503, 504].includes(res.status) && attempt < 2) {
      const ra = Number(res.headers.get("retry-after"));
      await new Promise((r) => setTimeout(r, Math.min(ra > 0 ? ra * 1000 : 3000 * (attempt + 1), 15_000)));
      continue;
    }
    if (res.status === 401 || res.status === 403) throw new Error(tr(lang, "مفتاح Meta غير صحيح أو مالوش صلاحية على نموذج الصور", "The Meta key is invalid or has no access to the image model"));
    let msg = "";
    try {
      msg = JSON.parse(text)?.error?.message || "";
    } catch {}
    throw new Error(`${tr(lang, "نموذج الصور رجّع خطأ", "Image model error")} ${res.status}${msg ? `: ${String(msg).slice(0, 200)}` : ""}`);
  }
  throw new Error(tr(lang, "نموذج الصور مشغول، جرّب كمان شوية", "The image model is busy, please try again shortly"));
}
