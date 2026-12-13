import { autoFixOverlaps } from "../analysis";
import { generateRulesSpec, sanitizeSpec } from "../generator";
import type { BoothInput, GenerationResult } from "../schema";
import { chatWithClaude, generateWithClaude, listClaudeModels } from "./claude";
import { chatWithCompat, generateWithCompat, listCompatModels } from "./compat";
import { localChat } from "./localChat";
import type { BriefPatch } from "./chatPrompt";
import type { ChatTurn } from "./chatTypes";
import type { AiProvider, ProviderOptions, StatusFn } from "./types";
import { tr, type Lang } from "../i18n";

export function serverKeys() {
  return {
    claude: Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN),
    meta: Boolean(process.env.META_API_KEY),
    custom: Boolean(process.env.CUSTOM_API_KEY && process.env.CUSTOM_BASE_URL),
  };
}

/** يحدد المزوّد الفعلي: auto → أول مزوّد عنده مفتاح، وإلا المحرك المحلي */
export function resolveProvider(opts: ProviderOptions): AiProvider | "rules" {
  if (opts.provider !== "auto") return opts.provider;
  const k = serverKeys();
  return k.claude ? "claude" : k.meta ? "meta" : k.custom ? "custom" : "rules";
}

/** يولّد التصميم، ثم يتحقق من المقاسات ويعيد حساب التكلفة */
export async function generateBooth(input: BoothInput, opts: ProviderOptions, onStatus: StatusFn): Promise<GenerationResult> {
  const L = (ar: string, en: string) => tr(input.lang, ar, en);
  onStatus(L("بناء التصميم المبدئي بالمقاسات…", "Building the base layout to exact dimensions…"));
  const baseline = generateRulesSpec(input);
  const provider = resolveProvider(opts);
  if (provider === "rules") return { spec: baseline, source: "rules", warnings: [], research: [] };

  try {
    const res =
      provider === "claude"
        ? await generateWithClaude(input, baseline, { apiKey: opts.apiKey, model: opts.model, onStatus })
        : await generateWithCompat(input, baseline, { provider, apiKey: opts.apiKey, model: opts.model, baseUrl: opts.baseUrl, onStatus });
    onStatus(L("التحقق من الالتزام بالمقاسات والقيود…", "Checking dimensions and constraints…"));
    const clean = sanitizeSpec(res.spec, input);
    if (clean.spec.elements.length < 3) throw new Error(L("التصميم الناتج ناقص", "The generated design is incomplete"));
    // الموديلات أحياناً بتحط عناصر جوه بعض: نفصلها تلقائياً
    const fixed = autoFixOverlaps(clean.spec);
    const warnings = [...clean.warnings];
    if (fixed.moved.length) warnings.push(L(`تم فصل عناصر متداخلة تلقائياً: ${fixed.moved.slice(0, 5).join("، ")}`, `Automatically separated overlapping elements: ${fixed.moved.slice(0, 5).join(", ")}`));
    return { spec: fixed.spec, source: "ai", provider, model: res.model, warnings, research: res.research };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    onStatus(L(`تعذّر استخدام الـ AI (${msg}) — استخدام محرك التصميم المحلي`, `Could not use the AI (${msg}) — falling back to the local design engine`));
    return { spec: baseline, source: "rules", warnings: [L(`تعذّر التوليد بالـ AI: ${msg}`, `AI generation failed: ${msg}`)], research: [] };
  }
}

export async function chat(turns: ChatTurn[], brief: BoothInput, opts: ProviderOptions, lang: Lang = "ar"): Promise<{ reply: string; patch: BriefPatch; model: string }> {
  const provider = resolveProvider(opts);
  if (provider === "rules") return localChat(turns, brief, lang);
  if (provider === "claude") return chatWithClaude(turns, brief, { apiKey: opts.apiKey, model: opts.model, lang });
  return chatWithCompat(turns, brief, { provider, apiKey: opts.apiKey, model: opts.model, baseUrl: opts.baseUrl, lang });
}

export async function listModels(opts: ProviderOptions, lang: Lang = "ar"): Promise<string[]> {
  const provider = resolveProvider(opts);
  if (provider === "rules") return [];
  if (provider === "claude") return listClaudeModels(opts.apiKey);
  return listCompatModels({ provider, apiKey: opts.apiKey, baseUrl: opts.baseUrl, lang });
}
