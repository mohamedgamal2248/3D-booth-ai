import type { AiProvider } from "./types";

/** إعدادات المزوّدين الجاهزة (آمنة للاستخدام في المتصفح) */
export interface ProviderPreset {
  id: AiProvider;
  name: string;
  description: string;
  baseUrl: string;
  baseUrlEditable: boolean;
  keyPlaceholder: string;
  defaultModel: string;
  suggestedModels: string[];
  docsUrl: string;
}

export const PROVIDERS: ProviderPreset[] = [
  {
    id: "claude",
    name: "Anthropic Claude",
    description: "تصميم + بحث على الويب عن أسعار المكونات",
    baseUrl: "https://api.anthropic.com",
    baseUrlEditable: false,
    keyPlaceholder: "sk-ant-…",
    defaultModel: "claude-opus-5-5",
    suggestedModels: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"],
    docsUrl: "https://platform.claude.com",
  },
  {
    id: "meta",
    name: "Meta Model API — Muse",
    description: "نماذج Muse عبر Chat Completions",
    baseUrl: "https://api.meta.ai/v1",
    baseUrlEditable: false,
    keyPlaceholder: "LLM_…",
    defaultModel: "muse-ember-1.1",
    suggestedModels: ["muse-ember-1.1", "muse-spark-1.3", "muse-spark-1.2", "muse-wonder-1.0", "muse-ember-1.0"],
    docsUrl: "https://dev.meta.ai/docs/overview",
  },
  {
    id: "custom",
    name: "مزوّد متوافق (OpenAI-compatible)",
    description: "أي API بصيغة Chat Completions",
    baseUrl: "",
    baseUrlEditable: true,
    keyPlaceholder: "API key",
    defaultModel: "",
    suggestedModels: [],
    docsUrl: "",
  },
];

export const presetFor = (id: AiProvider) => PROVIDERS.find((p) => p.id === id)!;
