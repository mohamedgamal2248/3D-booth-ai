import Anthropic from "@anthropic-ai/sdk";
import type { BetaContentBlock, BetaContentBlockParam, BetaMessageParam, BetaTool, BetaToolUnion } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { BoothSpecSchema, type BoothInput, type BoothSpec } from "../schema";
import { boothSpecJsonSchema, buildUserPrompt, systemPrompt } from "./prompt";
import { tr, type Lang } from "../i18n";
import type { ProviderResult, StatusFn } from "./types";
import type { ChatTurn } from "./chatTypes";
import { BriefPatchSchema, applyPatch, briefContext, briefPatchJsonSchema, chatSystem, type BriefPatch } from "./chatPrompt";

export const CLAUDE_DEFAULT_MODEL = "claude-opus-5-5";
const SUBMIT_TOOL = "submit_booth_design";
const MAX_TURNS = 8;

/**
 * توليد البوث عبر Claude:
 * - web_search للبحث عن أسعار المكونات في السوق المحلي
 * - أداة submit_booth_design لتسليم المواصفات كـ JSON مطابق للـ schema
 */
export async function generateWithClaude(
  input: BoothInput,
  baseline: BoothSpec,
  opts: { apiKey?: string; model?: string; onStatus: StatusFn },
): Promise<ProviderResult> {
  const L = (ar: string, en: string) => tr(input.lang, ar, en);
  const client = new Anthropic(opts.apiKey ? { apiKey: opts.apiKey } : {});
  const model = opts.model || process.env.BOOTH_AI_MODEL || CLAUDE_DEFAULT_MODEL;
  const research: { title: string; url: string }[] = [];

  const tools: BetaToolUnion[] = [
    {
      type: "web_search_20260318",
      name: "web_search",
      max_uses: 6,
    },
    {
      name: SUBMIT_TOOL,
      description:
        "سلّم التصميم النهائي الكامل للبوث (العناصر ثلاثية الأبعاد + قائمة التكلفة). استدعِ هذه الأداة مرة واحدة في النهاية بعد البحث عن الأسعار.",
      input_schema: boothSpecJsonSchema() as BetaTool["input_schema"],
      eager_input_streaming: true,
    },
  ];

  const messages: BetaMessageParam[] = [
    {
      role: "user",
      content:
        buildUserPrompt(input, baseline) +
        `\n\nالخطوات:\n1) ابحث على الويب (بحد أقصى 6 عمليات بحث) عن أسعار المكونات الأساسية في ${input.city || ""} ${input.country}: تكلفة بناء البوث للمتر المربع، إيجار الشاشات، الموكيت/الأرضيات، الطباعة الكبيرة، الأثاث.\n2) ثم استدعِ الأداة ${SUBMIT_TOOL} بالتصميم الكامل والتكلفة المبنية على ما وجدته.`,
    },
  ];

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    opts.onStatus(turn === 0 ? L(`Claude (${model}) بيحلل البيانات ويبحث عن الأسعار…`, `Claude (${model}) is analysing the brief and researching prices…`) : L("Claude بيكمل التصميم…", "Claude is finishing the design…"));
    const stream = client.beta.messages.stream({
      model,
      max_tokens: 64000,
      system: systemPrompt(input.lang),
      thinking: { type: "adaptive" },
      output_config: { effort: "high" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      tools,
      messages,
    });
    stream.on("contentBlock", (block: BetaContentBlock) => {
      if (block.type === "server_tool_use" && block.name === "web_search") {
        const q = (block.input as { query?: string })?.query;
        if (q) opts.onStatus(L(`بحث: ${q}`, `Searching: ${q}`));
      } else if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
        for (const r of block.content) {
          if (r.type === "web_search_result" && research.length < 30) research.push({ title: r.title, url: r.url });
        }
      } else if (block.type === "tool_use" && block.name === SUBMIT_TOOL) {
        opts.onStatus(L("استلام التصميم والتحقق من المقاسات…", "Receiving the design and checking dimensions…"));
      }
    });
    const msg = await stream.finalMessage();

    if (msg.stop_reason === "refusal") throw new Error(L("رفض النموذج الطلب", "The model declined the request"));
    if (msg.stop_reason === "max_tokens") throw new Error(L("الرد أطول من المسموح (max_tokens)", "The response exceeded the token limit (max_tokens)"));

    messages.push({ role: "assistant", content: msg.content });

    if (msg.stop_reason === "pause_turn") continue;

    const call = msg.content.find((b) => b.type === "tool_use" && b.name === SUBMIT_TOOL);
    if (call && call.type === "tool_use") {
      const parsed = BoothSpecSchema.safeParse(call.input);
      if (parsed.success) {
        return { spec: parsed.data, model: msg.model, research };
      }
      opts.onStatus(L("تصحيح أخطاء في صيغة التصميم…", "Fixing format errors in the design…"));
      messages.push({
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: call.id,
            is_error: true,
            content: `المدخلات لا تطابق الـ schema، صححها وأعد استدعاء الأداة:\n${parsed.error.issues
              .slice(0, 20)
              .map((i) => `${i.path.join(".")}: ${i.message}`)
              .join("\n")}`,
          },
        ],
      });
      continue;
    }

    // أنهى بدون استدعاء الأداة: اطلب التسليم
    messages.push({ role: "user", content: `استدعِ الأداة ${SUBMIT_TOOL} الآن بالتصميم الكامل.` });
  }
  throw new Error(L("لم يسلّم Claude التصميم بعد عدة محاولات", "Claude did not deliver the design after several attempts"));
}

/* ------------------------------------------------------------------ */
/*  الشات: يملأ بيانات البوث من كلام المستخدم                          */
/* ------------------------------------------------------------------ */

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

function toBlocks(turn: ChatTurn): string | BetaContentBlockParam[] {
  if (turn.role === "assistant" || !turn.images?.length) return turn.text || "(فارغ)";
  const blocks: BetaContentBlockParam[] = [];
  for (const url of turn.images) {
    const m = url.match(/^data:([^;]+);base64,(.+)$/);
    if (!m || !IMAGE_TYPES.includes(m[1] as ImageType)) continue;
    blocks.push({ type: "image", source: { type: "base64", media_type: m[1] as ImageType, data: m[2] } });
  }
  blocks.push({ type: "text", text: turn.text || "دي صورة مرجعية/لوجو للشركة." });
  return blocks;
}

export async function chatWithClaude(
  turns: ChatTurn[],
  brief: BoothInput,
  opts: { apiKey?: string; model?: string; lang?: Lang },
): Promise<{ reply: string; patch: BriefPatch; model: string }> {
  const L = (ar: string, en: string) => tr(opts.lang, ar, en);
  const client = new Anthropic(opts.apiKey ? { apiKey: opts.apiKey } : {});
  const model = opts.model || process.env.BOOTH_AI_MODEL || CLAUDE_DEFAULT_MODEL;
  const tool: BetaTool = {
    name: "update_brief",
    description: "حدّث بيانات البوث في النموذج بالحقول اللي فهمتها من كلام المستخدم أو صوره. ابعت الحقول المتغيرة بس.",
    input_schema: briefPatchJsonSchema() as BetaTool["input_schema"],
  };
  const messages: BetaMessageParam[] = turns.map((t) => ({ role: t.role, content: toBlocks(t) }));
  // أول رسالة لازم تكون من المستخدم
  while (messages.length && messages[0].role !== "user") messages.shift();
  let current = brief;
  let patch: BriefPatch = {};
  let servedModel = model;

  for (let i = 0; i < 4; i++) {
    const msg = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      system: `${chatSystem(opts.lang)}\n\n${briefContext(current, opts.lang)}`,
      thinking: { type: "adaptive" },
      output_config: { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      tools: [tool],
      messages,
    });
    servedModel = msg.model;
    if (msg.stop_reason === "refusal") return { reply: L("معلش، مقدرش أساعد في الطلب ده.", "Sorry, I cannot help with that request."), patch, model: servedModel };
    messages.push({ role: "assistant", content: msg.content });
    const calls = msg.content.filter((b) => b.type === "tool_use" && b.name === "update_brief");
    if (msg.stop_reason !== "tool_use" || !calls.length) {
      const reply = msg.content
        .filter((b) => b.type === "text")
        .map((b) => (b as { text: string }).text)
        .join("\n")
        .trim();
      return { reply: reply || L("تمام، حدّثت البيانات.", "Done, I have updated the brief."), patch, model: servedModel };
    }
    const results: BetaContentBlockParam[] = [];
    for (const c of calls) {
      if (c.type !== "tool_use") continue;
      const p = BriefPatchSchema.safeParse(c.input);
      if (!p.success) {
        results.push({ type: "tool_result", tool_use_id: c.id, is_error: true, content: p.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("\n") });
        continue;
      }
      const applied = applyPatch(current, p.data);
      if (applied.error) {
        results.push({ type: "tool_result", tool_use_id: c.id, is_error: true, content: applied.error });
        continue;
      }
      current = applied.brief;
      patch = { ...patch, ...p.data, colors: { ...(patch.colors ?? {}), ...(p.data.colors ?? {}) } };
      if (!p.data.colors && !Object.keys(patch.colors ?? {}).length) delete patch.colors;
      results.push({ type: "tool_result", tool_use_id: c.id, content: `تم. الحقول المتغيرة: ${applied.changed.join(", ") || "لا شيء"}` });
    }
    messages.push({ role: "user", content: results });
  }
  return { reply: L("حدّثت البيانات.", "I have updated the brief."), patch, model: servedModel };
}

export async function listClaudeModels(apiKey?: string): Promise<string[]> {
  const client = new Anthropic(apiKey ? { apiKey } : {});
  const ids: string[] = [];
  for await (const m of client.models.list({ limit: 100 })) ids.push(m.id);
  return ids;
}
