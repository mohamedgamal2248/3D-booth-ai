import { BoothSpecSchema, type BoothInput, type BoothSpec } from "../schema";
import { SYSTEM_PROMPT, boothSpecJsonSchema, buildUserPrompt } from "./prompt";
import type { ProviderResult, StatusFn } from "./types";

/**
 * مزوّد Meta Model API (نماذج Muse).
 * الـ API متوافق مع صيغة Chat Completions، فالرابط والموديل قابلين للتغيير
 * من المتغيرات أو من واجهة الموقع.
 */
export const META_DEFAULT_BASE_URL = "https://api.meta.ai/v1";
export const META_DEFAULT_MODEL = "muse-spark-1.3";
export const META_SUGGESTED_MODELS = ["muse-spark-1.3", "muse-spark-1.1", "muse-wonder-1.0", "muse-ember-1.0"];

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface ChatCompletionResponse {
  model?: string;
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
  error?: { message?: string };
}

export async function generateWithMeta(
  input: BoothInput,
  baseline: BoothSpec,
  opts: { apiKey?: string; model?: string; baseUrl?: string; onStatus: StatusFn },
): Promise<ProviderResult> {
  const apiKey = opts.apiKey || process.env.META_API_KEY;
  if (!apiKey) throw new Error("مفتاح Meta API غير موجود (META_API_KEY)");
  const baseUrl = (opts.baseUrl || process.env.META_BASE_URL || META_DEFAULT_BASE_URL).replace(/\/+$/, "");
  const model = opts.model || process.env.META_MODEL || META_DEFAULT_MODEL;

  const messages: ChatMessage[] = [
    {
      role: "system",
      content:
        SYSTEM_PROMPT +
        `\n\nأرجع رداً واحداً فقط: كائن JSON صالح بدون أي نص قبله أو بعده وبدون Markdown، مطابق تماماً لهذا الـ JSON Schema:\n${JSON.stringify(boothSpecJsonSchema())}`,
    },
    { role: "user", content: buildUserPrompt(input, baseline) },
  ];

  let useJsonMode = true;
  for (let attempt = 0; attempt < 3; attempt++) {
    opts.onStatus(attempt === 0 ? `Meta ${model} بيصمم البوث…` : `Meta ${model}: تصحيح صيغة التصميم (محاولة ${attempt + 1})…`);
    const body: Record<string, unknown> = {
      model,
      messages,
      max_completion_tokens: 32000,
    };
    if (useJsonMode) body.response_format = { type: "json_object" };

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(280_000),
    });
    const text = await res.text();
    if (!res.ok) {
      // بعض النماذج لا تدعم response_format: نعيد المحاولة بدونه
      if (useJsonMode && res.status === 400 && /response_format|json/i.test(text)) {
        useJsonMode = false;
        attempt--;
        continue;
      }
      throw new Error(`Meta API ${res.status}: ${text.slice(0, 300)}`);
    }
    let data: ChatCompletionResponse;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error("رد غير مفهوم من Meta API");
    }
    const content = data.choices?.[0]?.message?.content ?? "";
    if (data.choices?.[0]?.finish_reason === "length") throw new Error("الرد اتقطع (الحد الأقصى للتوكنز)");

    let json: unknown;
    try {
      json = extractJson(content);
    } catch {
      messages.push({ role: "assistant", content }, { role: "user", content: "الرد ليس JSON صالحاً. أعد إرسال كائن JSON فقط." });
      continue;
    }
    const parsed = BoothSpecSchema.safeParse(json);
    if (parsed.success) return { spec: parsed.data, model: data.model || model, research: [] };

    messages.push(
      { role: "assistant", content },
      {
        role: "user",
        content: `الـ JSON لا يطابق الـ schema. صحح هذه الأخطاء وأعد إرسال الكائن كاملاً:\n${parsed.error.issues
          .slice(0, 20)
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("\n")}`,
      },
    );
  }
  throw new Error("لم يرجع نموذج Meta تصميماً صالحاً بعد عدة محاولات");
}

function extractJson(content: string): unknown {
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : content;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no json");
  return JSON.parse(raw.slice(start, end + 1));
}
