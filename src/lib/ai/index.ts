import { generateRulesSpec, sanitizeSpec } from "../generator";
import type { BoothInput, GenerationResult } from "../schema";
import { generateWithClaude } from "./claude";
import { generateWithMeta } from "./meta";
import type { ProviderOptions, StatusFn } from "./types";

function hasClaudeCreds(opts: ProviderOptions) {
  return Boolean((opts.provider === "claude" && opts.apiKey) || process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}
function hasMetaCreds(opts: ProviderOptions) {
  return Boolean((opts.provider === "meta" && opts.apiKey) || process.env.META_API_KEY);
}

/** يختار المزوّد، يولّد التصميم، ثم يتحقق من المقاسات ويعيد حساب التكلفة */
export async function generateBooth(input: BoothInput, opts: ProviderOptions, onStatus: StatusFn): Promise<GenerationResult> {
  onStatus("بناء التصميم المبدئي بالمقاسات…");
  const baseline = generateRulesSpec(input);

  let provider = opts.provider;
  if (provider === "auto") provider = hasClaudeCreds(opts) ? "claude" : hasMetaCreds(opts) ? "meta" : "rules";

  if (provider === "rules") {
    return { spec: baseline, source: "rules", warnings: [], research: [] };
  }

  try {
    const res =
      provider === "claude"
        ? await generateWithClaude(input, baseline, { apiKey: opts.apiKey, model: opts.model, onStatus })
        : await generateWithMeta(input, baseline, { apiKey: opts.apiKey, model: opts.model, baseUrl: opts.baseUrl, onStatus });
    onStatus("التحقق من الالتزام بالمقاسات والقيود…");
    const { spec, warnings } = sanitizeSpec(res.spec, input);
    if (spec.elements.length < 3) throw new Error("التصميم الناتج ناقص");
    return { spec, source: "ai", provider, model: res.model, warnings, research: res.research };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    onStatus(`تعذّر استخدام الـ AI (${msg}) — استخدام محرك التصميم المحلي`);
    return { spec: baseline, source: "rules", warnings: [`تعذّر التوليد بالـ AI: ${msg}`], research: [] };
  }
}
