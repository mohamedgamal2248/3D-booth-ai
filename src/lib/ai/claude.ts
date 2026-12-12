import Anthropic from "@anthropic-ai/sdk";
import type { BetaContentBlock, BetaMessageParam, BetaTool, BetaToolUnion } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { BoothSpecSchema, type BoothInput, type BoothSpec } from "../schema";
import { SYSTEM_PROMPT, boothSpecJsonSchema, buildUserPrompt } from "./prompt";
import type { ProviderResult, StatusFn } from "./types";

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
    opts.onStatus(turn === 0 ? `Claude (${model}) بيحلل البيانات ويبحث عن الأسعار…` : "Claude بيكمل التصميم…");
    const stream = client.beta.messages.stream({
      model,
      max_tokens: 64000,
      system: SYSTEM_PROMPT,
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
        if (q) opts.onStatus(`بحث: ${q}`);
      } else if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
        for (const r of block.content) {
          if (r.type === "web_search_result" && research.length < 30) research.push({ title: r.title, url: r.url });
        }
      } else if (block.type === "tool_use" && block.name === SUBMIT_TOOL) {
        opts.onStatus("استلام التصميم والتحقق من المقاسات…");
      }
    });
    const msg = await stream.finalMessage();

    if (msg.stop_reason === "refusal") throw new Error("رفض النموذج الطلب");
    if (msg.stop_reason === "max_tokens") throw new Error("الرد أطول من المسموح (max_tokens)");

    messages.push({ role: "assistant", content: msg.content });

    if (msg.stop_reason === "pause_turn") continue;

    const call = msg.content.find((b) => b.type === "tool_use" && b.name === SUBMIT_TOOL);
    if (call && call.type === "tool_use") {
      const parsed = BoothSpecSchema.safeParse(call.input);
      if (parsed.success) {
        return { spec: parsed.data, model: msg.model, research };
      }
      opts.onStatus("تصحيح أخطاء في صيغة التصميم…");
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
  throw new Error("لم يسلّم Claude التصميم بعد عدة محاولات");
}
