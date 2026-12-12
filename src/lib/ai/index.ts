import { autoFixOverlaps } from "../analysis";
import { generateRulesSpec, sanitizeSpec } from "../generator";
import type { BoothInput, GenerationResult } from "../schema";
import { chatWithClaude, generateWithClaude, listClaudeModels } from "./claude";
import { chatWithCompat, generateWithCompat, listCompatModels } from "./compat";
import { localChat } from "./localChat";
import type { BriefPatch } from "./chatPrompt";
import type { ChatTurn } from "./chatTypes";
import type { AiProvider, ProviderOptions, StatusFn } from "./types";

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
  onStatus("بناء التصميم المبدئي بالمقاسات…");
  const baseline = generateRulesSpec(input);
  const provider = resolveProvider(opts);
  if (provider === "rules") return { spec: baseline, source: "rules", warnings: [], research: [] };

  try {
    const res =
      provider === "claude"
        ? await generateWithClaude(input, baseline, { apiKey: opts.apiKey, model: opts.model, onStatus })
        : await generateWithCompat(input, baseline, { provider, apiKey: opts.apiKey, model: opts.model, baseUrl: opts.baseUrl, onStatus });
    onStatus("التحقق من الالتزام بالمقاسات والقيود…");
    const clean = sanitizeSpec(res.spec, input);
    if (clean.spec.elements.length < 3) throw new Error("التصميم الناتج ناقص");
    // الموديلات أحياناً بتحط عناصر جوه بعض: نفصلها تلقائياً
    const fixed = autoFixOverlaps(clean.spec);
    const warnings = [...clean.warnings];
    if (fixed.moved.length) warnings.push(`تم فصل عناصر متداخلة تلقائياً: ${fixed.moved.slice(0, 5).join("، ")}`);
    return { spec: fixed.spec, source: "ai", provider, model: res.model, warnings, research: res.research };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    onStatus(`تعذّر استخدام الـ AI (${msg}) — استخدام محرك التصميم المحلي`);
    return { spec: baseline, source: "rules", warnings: [`تعذّر التوليد بالـ AI: ${msg}`], research: [] };
  }
}

export async function chat(turns: ChatTurn[], brief: BoothInput, opts: ProviderOptions): Promise<{ reply: string; patch: BriefPatch; model: string }> {
  const provider = resolveProvider(opts);
  if (provider === "rules") return localChat(turns, brief);
  if (provider === "claude") return chatWithClaude(turns, brief, { apiKey: opts.apiKey, model: opts.model });
  return chatWithCompat(turns, brief, { provider, apiKey: opts.apiKey, model: opts.model, baseUrl: opts.baseUrl });
}

export async function listModels(opts: ProviderOptions): Promise<string[]> {
  const provider = resolveProvider(opts);
  if (provider === "rules") return [];
  if (provider === "claude") return listClaudeModels(opts.apiKey);
  return listCompatModels({ provider, apiKey: opts.apiKey, baseUrl: opts.baseUrl });
}
