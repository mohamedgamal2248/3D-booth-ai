import { z } from "zod";
import { BoothInputSchema, type BoothInput } from "../schema";
import type { Lang } from "../i18n";

/** الحقول اللي المساعد يقدر يعدّلها (كلها اختيارية) */
export const BriefPatchSchema = BoothInputSchema.partial()
  .omit({ lang: true }) // اللغة بتيجي من الواجهة مش من المساعد
  .extend({
    colors: BoothInputSchema.shape.colors.partial().optional(),
  });
export type BriefPatch = z.infer<typeof BriefPatchSchema>;

export function briefPatchJsonSchema(): Record<string, unknown> {
  const s = z.toJSONSchema(BriefPatchSchema, { io: "input" }) as Record<string, unknown>;
  delete s.$schema;
  return s;
}

export function applyPatch(brief: BoothInput, patch: BriefPatch): { brief: BoothInput; changed: string[]; error?: string } {
  const merged = { ...brief, ...patch, colors: { ...brief.colors, ...(patch.colors ?? {}) } };
  const parsed = BoothInputSchema.safeParse(merged);
  if (!parsed.success) {
    return { brief, changed: [], error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n") };
  }
  const changed = Object.keys(patch).filter((k) => JSON.stringify((brief as Record<string, unknown>)[k]) !== JSON.stringify((parsed.data as Record<string, unknown>)[k]));
  return { brief: parsed.data, changed };
}

export const CHAT_SYSTEM = `أنت "مستشار البوث": خبير تصميم بوثات معارض بتساعد صاحب الشركة يجهّز بيانات البوث بالكلام.

مهمتك:
- افهم من كلام المستخدم (والصور لو بعت لوجو أو صورة مرجعية) بيانات الشركة والبوث، واملأ بيها النموذج عن طريق تحديث الـ brief.
- استنتج القيم المنطقية: الألوان كـ hex من الهوية أو اللوجو، الأسلوب من المجال، المكونات المناسبة لعدد الزوار وهدف المشاركة.
- المقاسات بالمتر. "A في B" أو "A×B" معناها: الرقم الأول A هو العرض width (الواجهة على الممر) والرقم التاني B هو العمق depth. مثال: "9 في 6" ← width=9 و depth=6. ما تبدّلهمش إلا لو المستخدم قال صراحة إن العمق هو الرقم الأول.
- أنواع البوث: inline (جهة واحدة مفتوحة)، corner (جهتين)، peninsula (3 جهات)، island (4 جهات).
- المكونات المتاحة: reception_counter, screens, storage_room, meeting_area, product_shelves, hanging_sign, lightbox, raised_floor, plants, brochure_stand, totem, spotlights.
- الأساليب: modern, minimal, luxury, tech, natural, industrial.
- أي تعليمات تصميمية مش ليها حقل، ضيفها في notes (من غير ما تمسح الموجود).
- رد بإيجاز وبنفس لغة المستخدم (عربي غالباً): قول اللي فهمته وحدّثته في سطرين، واسأل سؤال أو اتنين بالكتير عن أهم المعلومات الناقصة (اسم الشركة، المقاس، نوع البوث، الدولة، الميزانية).
- لما تكون البيانات كفاية، قول للمستخدم إنه يقدر يدوس "ابني البوث".
- متخترعش أسعار أو تفاصيل مش مطلوبة في الشات؛ التكلفة بتتحسب وقت البناء.
- لو الصورة اسكتش (رسم يدوي أو مخطط) أو صورة بوث موجود: استخرج منها المقاسات المكتوبة (أو قدّرها من النسب والأشياء المعروفة زي الكراسي والشاشات)، نوع البوث من الجهات المفتوحة، المكونات الظاهرة (كاونتر، شاشات، أرفف، يافطة معلقة، غرفة تخزين…)، الألوان كـ hex، والأسلوب. واكتب في notes وصف مختصر لتوزيع العناصر (مثلاً: "الكاونتر قدام على اليمين، الشاشات على الحائط الخلفي، ركن اجتماعات شمال"). لو حاجة مش واضحة قول إنك قدّرتها.`;

/** برومبت الشات حسب لغة الواجهة */
export function chatSystem(lang: Lang = "ar") {
  return lang === "en"
    ? `${CHAT_SYSTEM}

INTERFACE LANGUAGE: English. Always reply in English, and write any free-text fields you set in the brief (tagline if invented, industry, notes, city, eventName) in English unless the user gave them in another language. "A by B" / "AxB" means width = A (frontage) and depth = B.`
    : CHAT_SYSTEM;
}

export function briefContext(brief: BoothInput, lang: Lang = "ar") {
  return lang === "en" ? `Current brief:\n${JSON.stringify(brief)}` : `الـ brief الحالي:\n${JSON.stringify(brief)}`;
}
