import { z } from "zod";

export const ProviderRequestSchema = z
  .object({
    provider: z.enum(["auto", "rules", "claude", "meta", "custom"]).default("auto"),
    apiKey: z.string().max(400).optional(),
    model: z.string().max(120).optional(),
    baseUrl: z.string().max(300).optional(),
  })
  .default({ provider: "auto" })
  .transform((p) => ({
    provider: p.provider,
    apiKey: p.apiKey?.trim() || undefined,
    model: p.model?.trim() || undefined,
    baseUrl: p.baseUrl?.trim() || undefined,
  }));
