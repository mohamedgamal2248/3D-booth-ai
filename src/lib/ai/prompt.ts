import { z } from "zod";
import { BoothSpecSchema, ELEMENT_TYPES, MATERIALS, type BoothInput, type BoothSpec } from "../schema";
import { regionFor } from "../cost";
import type { Lang } from "../i18n";

/** JSON Schema لمواصفات البوث (مصدر واحد من Zod) */
export function boothSpecJsonSchema(): Record<string, unknown> {
  const s = z.toJSONSchema(BoothSpecSchema) as Record<string, unknown>;
  delete s.$schema;
  return s;
}

export const SYSTEM_PROMPT = `أنت مصمم بوثات معارض (Exhibition booth designer) ومهندس تصنيع وخبير تكاليف.
مهمتك: تصميم بوث ثلاثي الأبعاد لشركة بناءً على بياناتها، بحيث يُرسم مباشرة بـ Three.js من مواصفات JSON.

نظام الإحداثيات (إلزامي):
- الوحدة: المتر. نقطة الأصل (0,0) في منتصف الأرضية. X = العرض (من -width/2 إلى +width/2)، Z = العمق (من -depth/2 إلى +depth/2)، الممر الرئيسي للزوار في اتجاه +Z، والمحور Y لأعلى.
- كل عنصر صندوق محلي أبعاده width (على X المحلي) × depth (على Z المحلي) × height، مركزه (x, z)، وقاعدته على ارتفاع y، ويدور حول Y بـ rotationY درجة.
- الوجه الأمامي للعنصر (اللي عليه النص/الجرافيك/الشاشة) هو اتجاه +Z المحلي. الحائط الأيسر rotationY=90 ليواجه الداخل، والأيمن rotationY=-90.
- لازم كل عنصر يكون بالكامل داخل حدود الأرضية، ولا يتجاوز أي عنصر أقصى ارتفاع مسموح (y + height <= maxHeight).
- العناصر الموجودة على أرضية مرفوعة: y = ارتفاع الـ platform.
- العناصر المعلقة على حائط (شاشات، لايت بوكس): ضعها ملاصقة لوجه الحائط الداخلي بدون تداخل.
- الجوانب المفتوحة openSides يجب أن تبقى مفتوحة بدون حوائط (front دايماً مفتوح).
- أنواع العناصر المسموحة: ${ELEMENT_TYPES.join(", ")}.
- المواد المسموحة: ${MATERIALS.join(", ")}.
- shape: box للأغلب، cylinder للطاولات الدائرية والنباتات والأعمدة الدائرية، ring أو square_ring لليافطة المعلقة.
- لا تضع عناصر متداخلة، واترك ممرات حركة داخلية لا تقل عن 0.9 م.

التكلفة:
- اكتب قائمة تكلفة تفصيلية (BOM) بعملة البلد، بأسعار واقعية للسوق المحلي في المدينة المذكورة: الهيكل، الأرضيات، الطباعة، الأثاث (شراء أو إيجار)، الشاشات (إيجار لعدد أيام المعرض)، الإضاءة، الكهرباء، التركيب والفك، النقل، التصميم.
- total لكل بند = quantity × unitPrice. اذكر في source رابط المصدر لو بحثت، أو "تقدير".
- لا تضف إيجار المساحة إلا لو المستخدم طلبه.
- لو فيه ميزانية، حاول تلتزم بيها واذكر في assumptions لو التصميم أعلى منها.

مستوى التصميم (tier):
- economy: أقل تكلفة ممكنة: MDF مدهون، موكيت، أثاث بالإيجار، بدون أرضية مرفوعة أو عناصر معلقة إلا لو مطلوبة صراحة.
- balanced: توازن بين التأثير والتكلفة.
- premium: تشطيبات فاخرة (قشرة خشب، قماش مشدود بإضاءة خلفية، باركيه، أرضية مرفوعة، إضاءة مركّزة، يافطة معلقة لو الارتفاع يسمح).

اكتب كل النصوص الوصفية (label, conceptSummary, notes, assumptions, fabricationNotes, item, specification) بالعربي.`;

/** تعليمات لغة المخرجات: كل النصوص اللي هتظهر للمستخدم بلغة الواجهة */
export function outputLanguageRule(lang: Lang = "ar") {
  return lang === "en"
    ? "OUTPUT LANGUAGE: English. Write every descriptive text field (title, label, conceptSummary, notes, assumptions, fabricationNotes, item, specification, unit, source) in clear, professional English. Do not use Arabic anywhere in the output."
    : "لغة المخرجات: العربي. اكتب كل النصوص الوصفية (title, label, conceptSummary, notes, assumptions, fabricationNotes, item, specification, unit) بالعربي.";
}

/** برومبت النظام حسب اللغة */
export function systemPrompt(lang: Lang = "ar") {
  return `${SYSTEM_PROMPT}\n\n${outputLanguageRule(lang)}`;
}

export function buildUserPrompt(input: BoothInput, baseline: BoothSpec): string {
  const reg = regionFor(input.country);
  const currency = input.currency || reg.currency;
  return `بيانات الشركة والبوث:
${JSON.stringify(input, null, 2)}

العملة المطلوبة للتكلفة: ${currency}
نسبة الضريبة المتوقعة في البلد: ${reg.vat}%

هذا تصميم مبدئي محسوب بالقواعد ومطابق للمقاسات. حسّنه إبداعياً (التوزيع، الألوان، العناصر، التشطيبات) بما يناسب الصناعة والأسلوب والملاحظات، مع الالتزام التام بالمقاسات والقيود:
${JSON.stringify({ ...baseline, cost: { ...baseline.cost, items: baseline.cost.items.slice(0, 40) } })}

${outputLanguageRule(input.lang)}`;
}
