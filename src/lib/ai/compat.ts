import { BoothSpecSchema, type BoothInput, type BoothSpec } from "../schema";
import { SYSTEM_PROMPT, boothSpecJsonSchema, buildUserPrompt } from "./prompt";
import { BriefPatchSchema, CHAT_SYSTEM, briefContext, type BriefPatch } from "./chatPrompt";
import { presetFor } from "./providers";
import type { ChatTurn } from "./chatTypes";
import type { ProviderResult, StatusFn } from "./types";

/**
 * مزوّد متوافق مع صيغة Chat Completions:
 * - Meta Model API (نماذج Muse) برابط جاهز
 * - أي مزوّد مخصص برابط يحدده المستخدم
 */

export interface CompatOptions {
  provider: "meta" | "custom";
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}

interface ResolvedCompat {
  apiKey: string;
  baseUrl: string;
  model: string;
  label: string;
}

export function resolveCompat(o: CompatOptions): ResolvedCompat {
  const env = o.provider === "meta" ? { key: process.env.META_API_KEY, base: process.env.META_BASE_URL, model: process.env.META_MODEL } : { key: process.env.CUSTOM_API_KEY, base: process.env.CUSTOM_BASE_URL, model: process.env.CUSTOM_MODEL };
  const preset = presetFor(o.provider);
  const apiKey = o.apiKey || env.key || "";
  const baseUrl = (o.provider === "meta" ? env.base || preset.baseUrl : o.baseUrl || env.base || "").replace(/\/+$/, "");
  const model = o.model || env.model || preset.defaultModel;
  if (!apiKey) throw new Error(`مفتاح ${preset.name} غير موجود — ضيفه من الإعدادات`);
  if (!/^https:\/\//.test(baseUrl)) throw new Error("الـ Base URL لازم يبدأ بـ https://");
  if (!model) throw new Error("اختار موديل من الإعدادات");
  return { apiKey, baseUrl, model, label: o.provider === "meta" ? "Meta" : "المزوّد" };
}

type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
interface Msg {
  role: "system" | "user" | "assistant";
  content: string | Part[];
}

async function complete(r: ResolvedCompat, messages: Msg[], json: boolean, maxTokens: number) {
  let useJson = json;
  for (let i = 0; i < 2; i++) {
    const body: Record<string, unknown> = { model: r.model, messages, max_completion_tokens: maxTokens };
    if (useJson) body.response_format = { type: "json_object" };
    const res = await fetch(`${r.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${r.apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(280_000),
    });
    const text = await res.text();
    if (!res.ok) {
      if (useJson && res.status === 400 && /response_format|json/i.test(text)) {
        useJson = false;
        continue;
      }
      throw new Error(`${r.label} API ${res.status}: ${text.slice(0, 300)}`);
    }
    let data: { model?: string; choices?: { message?: { content?: string | null }; finish_reason?: string }[] };
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(`رد غير مفهوم من ${r.label} API`);
    }
    const choice = data.choices?.[0];
    if (choice?.finish_reason === "length") throw new Error("الرد اتقطع (الحد الأقصى للتوكنز)");
    return { content: choice?.message?.content ?? "", model: data.model || r.model };
  }
  throw new Error("فشل الطلب");
}

export function extractJson(content: string): unknown {
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : content;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no json");
  return JSON.parse(raw.slice(start, end + 1));
}

export async function generateWithCompat(input: BoothInput, baseline: BoothSpec, opts: CompatOptions & { onStatus: StatusFn }): Promise<ProviderResult> {
  const r = resolveCompat(opts);
  const messages: Msg[] = [
    {
      role: "system",
      content: SYSTEM_PROMPT + `\n\nأرجع رداً واحداً فقط: كائن JSON صالح بدون أي نص قبله أو بعده وبدون Markdown، مطابق تماماً لهذا الـ JSON Schema:\n${JSON.stringify(boothSpecJsonSchema())}`,
    },
    { role: "user", content: buildUserPrompt(input, baseline) },
  ];
  for (let attempt = 0; attempt < 3; attempt++) {
    opts.onStatus(attempt === 0 ? `${r.model} بيصمم البوث…` : `${r.model}: تصحيح صيغة التصميم (محاولة ${attempt + 1})…`);
    const { content, model } = await complete(r, messages, true, 32000);
    let json: unknown;
    try {
      json = extractJson(content);
    } catch {
      messages.push({ role: "assistant", content }, { role: "user", content: "الرد ليس JSON صالحاً. أعد إرسال كائن JSON فقط." });
      continue;
    }
    const parsed = BoothSpecSchema.safeParse(json);
    if (parsed.success) return { spec: parsed.data, model, research: [] };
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
  throw new Error("لم يرجع النموذج تصميماً صالحاً بعد عدة محاولات");
}

export async function chatWithCompat(turns: ChatTurn[], brief: BoothInput, opts: CompatOptions): Promise<{ reply: string; patch: BriefPatch; model: string }> {
  const r = resolveCompat(opts);
  const messages: Msg[] = [
    {
      role: "system",
      content:
        CHAT_SYSTEM +
        `\n\n${briefContext(brief)}\n\nأرجع دايماً كائن JSON فقط بالشكل: {"reply": "ردك للمستخدم", "brief_patch": { الحقول اللي اتغيرت بس }}. brief_patch ممكن يكون {} لو مفيش تغيير.`,
    },
    ...turns.map<Msg>((t) =>
      t.images?.length && t.role === "user"
        ? { role: "user", content: [{ type: "text", text: t.text || "(صورة)" }, ...t.images.map<Part>((url) => ({ type: "image_url", image_url: { url } }))] }
        : { role: t.role, content: t.text },
    ),
  ];
  const { content, model } = await complete(r, messages, true, 4000);
  try {
    const j = extractJson(content) as { reply?: string; brief_patch?: unknown };
    const p = BriefPatchSchema.safeParse(j.brief_patch ?? {});
    return { reply: j.reply || "تمام.", patch: p.success ? p.data : {}, model };
  } catch {
    return { reply: content || "تمام.", patch: {}, model };
  }
}

export async function listCompatModels(opts: CompatOptions): Promise<string[]> {
  const r = resolveCompat({ ...opts, model: opts.model || "x" });
  const res = await fetch(`${r.baseUrl}/models`, { headers: { Authorization: `Bearer ${r.apiKey}` }, signal: AbortSignal.timeout(20_000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${r.label} API ${res.status}: ${text.slice(0, 200)}`);
  const data = JSON.parse(text) as { data?: { id: string }[]; models?: { id?: string; name?: string }[] };
  const ids = (data.data ?? data.models ?? []).map((m) => (m as { id?: string; name?: string }).id || (m as { name?: string }).name || "").filter(Boolean);
  return [...new Set(ids)].sort();
}
