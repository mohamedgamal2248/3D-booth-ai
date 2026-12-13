import type { BoothInput, Tier } from "./schema";
import type { Lang } from "./i18n";

type Feature = BoothInput["features"][number];

export interface TierInfo {
  id: Tier;
  label: string;
  desc: string;
}

export const TIER_INFO: Record<Tier, TierInfo> = {
  economy: { id: "economy", label: "اقتصادي", desc: "أقل تكلفة: MDF وموكيت وأثاث بالإيجار" },
  balanced: { id: "balanced", label: "متوازن", desc: "تأثير قوي بتكلفة معقولة" },
  premium: { id: "premium", label: "فاخر", desc: "تشطيبات فاخرة وإضاءة وعناصر معلقة" },
};

export const TIER_INFO_EN: Record<Tier, TierInfo> = {
  economy: { id: "economy", label: "Economy", desc: "Lowest cost: MDF, carpet and rented furniture" },
  balanced: { id: "balanced", label: "Balanced", desc: "Strong impact at a sensible cost" },
  premium: { id: "premium", label: "Premium", desc: "Premium finishes, lighting and hanging elements" },
};

/** معلومات المستويات باللغة المطلوبة (نفس شكل TIER_INFO) */
export const tierInfo = (lang: Lang = "ar") => (lang === "en" ? TIER_INFO_EN : TIER_INFO);

// عناصر بتزوّد التكلفة من غير ما تكون أساسية
const ECONOMY_DROP: Feature[] = ["raised_floor", "totem", "lightbox", "hanging_sign", "spotlights"];
// عناصر بترفع مستوى البوث
const PREMIUM_ADD: Feature[] = ["raised_floor", "spotlights", "lightbox", "plants"];

/**
 * يحوّل نفس بيانات الشركة لـ 3 مستويات (اقتصادي / متوازن / فاخر).
 * بيغيّر المكونات والميزانية المستهدفة بس، والمقاسات والهوية تفضل زي ما هي.
 */
export function tierInput(input: BoothInput, tier: Tier): BoothInput {
  let features = [...input.features];
  let screensCount = input.screensCount;
  let budget = input.budget;
  if (tier === "economy") {
    features = features.filter((f) => !ECONOMY_DROP.includes(f));
    screensCount = Math.min(screensCount, 1);
    if (budget) budget = Math.round(budget * 0.7);
  } else if (tier === "premium") {
    const add = [...PREMIUM_ADD];
    // يافطة معلقة لما الارتفاع يسمح والبوث مفتوح من أكتر من جهة
    if (input.height >= 4 && (input.boothType === "island" || input.boothType === "peninsula")) add.push("hanging_sign");
    if (input.width * input.depth >= 18) add.push("totem");
    features = [...new Set([...features, ...add])];
    screensCount = Math.max(screensCount, Math.min(4, screensCount + 1));
    if (budget) budget = Math.round(budget * 1.4);
  }
  return { ...input, tier, features, screensCount, budget };
}

export const VARIANT_TIERS: Tier[] = ["economy", "balanced", "premium"];
