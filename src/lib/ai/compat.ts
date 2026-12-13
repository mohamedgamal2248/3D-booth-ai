import { BoothSpecSchema, type BoothInput, type BoothSpec } from "../schema";
import { boothSpecJsonSchema, buildUserPrompt, systemPrompt } from "./prompt";
import { BriefPatchSchema, briefContext, chatSystem, type BriefPatch } from "./chatPrompt";
import { tr, type Lang } from "../i18n";
import { presetFor } from "./providers";
import { assertPublicUrl } from "../netguard";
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
  /** لغة رسائل الخطأ والحالة */
  lang?: Lang;
}

interface ResolvedCompat {
  apiKey: string;
  baseUrl: string;
  model: string;
  label: string;
  lang?: Lang;
}

export function resolveCompat(o: CompatOptions): ResolvedCompat & { clientBase: boolean } {
  const L = (ar: string, en: string) => tr(o.lang, ar, en);
  const env = o.provider === "meta" ? { key: process.env.META_API_KEY, base: process.env.META_BASE_URL, model: process.env.META_MODEL } : { key: process.env.CUSTOM_API_KEY, base: process.env.CUSTOM_BASE_URL, model: process.env.CUSTOM_MODEL };
  const preset = presetFor(o.provider);
  const strip = (u?: string) => (u || "").replace(/\/+$/, "");
  // Meta: الرابط ثابت من السيرفر. المخصص: رابط المستخدم أو رابط السيرفر
  const clientBase = o.provider === "custom" && !!o.baseUrl && strip(o.baseUrl) !== strip(env.base);
  const baseUrl = o.provider === "meta" ? strip(env.base || preset.baseUrl) : strip(o.baseUrl || env.base);
  // مفتاح السيرفر ما يتبعتش أبداً لرابط حدده المستخدم
  const apiKey = o.apiKey || (clientBase ? "" : env.key) || "";
  const model = o.model || env.model || preset.defaultModel;
  if (!apiKey) throw new Error(L(`مفتاح ${preset.name} غير موجود — ضيفه من الإعدادات`, `No ${preset.name} API key — add one in Settings`));
  if (!/^https:\/\//.test(baseUrl)) throw new Error(L("الـ Base URL لازم يبدأ بـ https://", "The base URL must start with https://"));
  if (!model) throw new Error(L("اختار موديل من الإعدادات", "Choose a model in Settings"));
  return { apiKey, baseUrl, model, label: o.provider === "meta" ? "Meta" : L("المزوّد", "Provider"), clientBase, lang: o.lang };
}

/** يتأكد إن رابط المستخدم مش عنوان داخلي قبل أي طلب */
async function resolveSafe(o: CompatOptions) {
  const r = resolveCompat(o);
  if (r.clientBase) await assertPublicUrl(new URL(r.baseUrl), { httpsOnly: true, lang: o.lang });
  return r;
}

type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
interface Msg {
  role: "system" | "user" | "assistant";
  content: string | Part[];
}

async function complete(r: ResolvedCompat, messages: Msg[], json: boolean, maxTokens: number, effort?: "low" | "medium" | "high") {
  const L = (ar: string, en: string) => tr(r.lang, ar, en);
  let useJson = json;
  let useEffort = !!effort;
  let retries = 0;
  for (let i = 0; i < 6; i++) {
    const body: Record<string, unknown> = { model: r.model, messages, max_completion_tokens: maxTokens };
    if (useJson) body.response_format = { type: "json_object" };
    // موديلات التفكير: نحدد مستوى التفكير عشان ما يستهلكش كل الحد قبل الرد
    if (useEffort) body.reasoning_effort = effort;
    const res = await fetch(`${r.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${r.apiKey}` },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(280_000),
    });
    const text = await res.text();
    if (!res.ok) {
      if (useEffort && res.status === 400 && /reasoning/i.test(text)) {
        useEffort = false;
        continue;
      }
      if (useJson && res.status === 400 && /response_format|json/i.test(text)) {
        useJson = false;
        continue;
      }
      // ضغط مؤقت على السيرفر: نستنى ونعيد (بحد أقصى 3 مرات)
      if ([429, 500, 502, 503, 504].includes(res.status) && retries < 3) {
        retries++;
        const ra = Number(res.headers.get("retry-after"));
        await new Promise((ok) => setTimeout(ok, Math.min(20, Number.isFinite(ra) && ra > 0 ? ra : 3 * retries) * 1000));
        continue;
      }
      throw new Error(`${r.label} API ${res.status}: ${text.slice(0, 300)}`);
    }
    let data: { model?: string; choices?: { message?: { content?: string | null }; finish_reason?: string }[] };
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(L(`رد غير مفهوم من ${r.label} API`, `Unreadable response from the ${r.label} API`));
    }
    const choice = data.choices?.[0];
    const content = choice?.message?.content ?? "";
    if (choice?.finish_reason === "length")
      // موديلات التفكير (reasoning) ممكن تخلّص الحد في التفكير قبل ما تكتب الرد
      throw new Error(content.trim() ? L("الرد اتقطع (الحد الأقصى للتوكنز)", "The response was cut off (token limit)") : L(`${r.label}: الموديل استهلك حد الـ tokens في التفكير قبل الرد، جرّب تاني`, `${r.label}: the model used up its token limit while reasoning, please try again`));
    return { content, model: data.model || r.model };
  }
  throw new Error(L("فشل الطلب", "The request failed"));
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
  const r = await resolveSafe({ ...opts, lang: opts.lang ?? input.lang });
  const L = (ar: string, en: string) => tr(input.lang, ar, en);
  const messages: Msg[] = [
    {
      role: "system",
      content: systemPrompt(input.lang) + `\n\nأرجع رداً واحداً فقط: كائن JSON صالح بدون أي نص قبله أو بعده وبدون Markdown، مطابق تماماً لهذا الـ JSON Schema:\n${JSON.stringify(boothSpecJsonSchema())}`,
    },
    { role: "user", content: buildUserPrompt(input, baseline) },
  ];
  for (let attempt = 0; attempt < 3; attempt++) {
    opts.onStatus(attempt === 0 ? L(`${r.model} بيصمم البوث…`, `${r.model} is designing the booth…`) : L(`${r.model}: تصحيح صيغة التصميم (محاولة ${attempt + 1})…`, `${r.model}: fixing the design format (attempt ${attempt + 1})…`));
    const { content, model } = await complete(r, messages, true, 32000, "low");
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
  throw new Error(L("لم يرجع النموذج تصميماً صالحاً بعد عدة محاولات", "The model did not return a valid design after several attempts"));
}

export async function chatWithCompat(turns: ChatTurn[], brief: BoothInput, opts: CompatOptions): Promise<{ reply: string; patch: BriefPatch; model: string }> {
  const r = await resolveSafe(opts);
  const L = (ar: string, en: string) => tr(opts.lang, ar, en);
  const messages: Msg[] = [
    {
      role: "system",
      content:
        chatSystem(opts.lang) +
        `\n\n${briefContext(brief, opts.lang)}\n\nأرجع دايماً كائن JSON فقط بالشكل: {"reply": "ردك للمستخدم", "brief_patch": { الحقول اللي اتغيرت بس }}. brief_patch ممكن يكون {} لو مفيش تغيير.`,
    },
    ...turns.map<Msg>((t) =>
      t.images?.length && t.role === "user"
        ? { role: "user", content: [{ type: "text", text: t.text || L("(صورة)", "(image)") }, ...t.images.map<Part>((url) => ({ type: "image_url", image_url: { url } }))] }
        : { role: t.role, content: t.text },
    ),
  ];
  const { content, model } = await complete(r, messages, true, 12000, "low");
  try {
    const j = extractJson(content) as { reply?: string; brief_patch?: unknown };
    const p = BriefPatchSchema.safeParse(j.brief_patch ?? {});
    return { reply: j.reply || L("تمام.", "Done."), patch: p.success ? p.data : {}, model };
  } catch {
    return { reply: content || L("تمام.", "Done."), patch: {}, model };
  }
}

export async function listCompatModels(opts: CompatOptions): Promise<string[]> {
  const r = await resolveSafe({ ...opts, model: opts.model || "x" });
  const res = await fetch(`${r.baseUrl}/models`, { headers: { Authorization: `Bearer ${r.apiKey}` }, redirect: "error", signal: AbortSignal.timeout(20_000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${r.label} API ${res.status}: ${text.slice(0, 200)}`);
  const data = JSON.parse(text) as { data?: { id: string }[]; models?: { id?: string; name?: string }[] };
  const ids = (data.data ?? data.models ?? []).map((m) => (m as { id?: string; name?: string }).id || (m as { name?: string }).name || "").filter(Boolean);
  // نخفي الموديلات اللي مش بتاعة شات (صور، صوت، تقسيم صور، embeddings)
  const chatOnly = ids.filter((id) => !/(^sam-|image|voice|transcribe|tts|whisper|embed|moderation|dall-e|rerank)/i.test(id));
  return [...new Set(chatOnly.length ? chatOnly : ids)].sort();
}
