import { sanitizeSpec } from "./generator";
import { BoothInputSchema, BoothSpecSchema, type BoothInput, type GenerationResult } from "./schema";

/**
 * أي مشروع جاي من برّه (رابط مشاركة، ملف JSON، التخزين المحلي) بيتفحص هنا:
 * Schema كامل + sanitizeSpec (ألوان hex بس، مقاسات جوه الحدود) + روابط http(s) بس.
 * ده بيمنع حقن HTML/SVG أو روابط javascript: من ملف أو رابط متلاعب فيه.
 */
export function safeProject(raw: unknown): { input: BoothInput; result: GenerationResult } | null {
  const j = raw as { input?: unknown; result?: Record<string, unknown> } | null;
  const inp = BoothInputSchema.safeParse(j?.input);
  const spec = BoothSpecSchema.safeParse(j?.result?.spec);
  if (!inp.success || !spec.success) return null;
  const input = inp.data;
  const r = j!.result!;
  const str = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : undefined);
  const research = (Array.isArray(r.research) ? r.research : [])
    .filter((x): x is { title: unknown; url: unknown } => !!x && typeof x === "object")
    .map((x) => ({ title: str(x.title) ?? "", url: str(x.url, 2000) ?? "" }))
    .filter((x) => /^https?:\/\//i.test(x.url))
    .slice(0, 20);
  const warnings = (Array.isArray(r.warnings) ? r.warnings : []).map((w) => str(w, 400)).filter((w): w is string => !!w).slice(0, 30);
  const provider = (["claude", "meta", "custom"] as const).find((p) => p === r.provider);
  const fitted = sanitizeSpec(spec.data, input);
  // مصادر بنود التكلفة: روابط http(s) أو نص عادي
  fitted.spec.cost.items = fitted.spec.cost.items.map((i) => ({ ...i, source: /^[a-z][\w+.-]*:/i.test(i.source) && !/^https?:/i.test(i.source) ? (input.lang === "en" ? "Estimate" : "تقدير") : i.source }));
  return {
    input,
    result: {
      spec: fitted.spec,
      source: r.source === "ai" ? "ai" : "rules",
      provider,
      model: str(r.model, 120),
      warnings,
      research,
    },
  };
}
