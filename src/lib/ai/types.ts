import type { BoothSpec } from "../schema";

export type StatusFn = (message: string) => void;

export type ProviderId = "auto" | "claude" | "meta" | "rules";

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
