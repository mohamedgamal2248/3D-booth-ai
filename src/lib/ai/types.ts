import type { BoothSpec } from "../schema";

export type StatusFn = (message: string) => void;

/** مزوّدين الذكاء الاصطناعي */
export type AiProvider = "claude" | "meta" | "custom";
export type ProviderId = "auto" | "rules" | AiProvider;

export interface ProviderResult {
  spec: BoothSpec;
  model: string;
  research: { title: string; url: string }[];
}

export interface ProviderOptions {
  provider: ProviderId;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}
