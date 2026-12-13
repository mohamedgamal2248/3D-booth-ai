import type { CarbonInput } from "./event";
import { localeOf, tr, type Lang } from "./i18n";
import type { BoothInput, BoothSpec } from "./schema";

/* ------------------------------------------------------------------ */
/*  خطة ما قبل وأثناء وبعد المعرض: مهام بمواعيد نسبية لأول يوم معرض،    */
/*  محسوبة من مدة التصنيع وطريقة الشحن والعناصر اللي محتاجة موافقات.     */
/* ------------------------------------------------------------------ */

export type Phase = "before" | "during" | "after";

export interface PlanTask {
  id: string;
  /** أيام بالنسبة لأول يوم معرض (سالب = قبل) */
  offset: number;
  phase: Phase;
  title: string;
  detail: string;
}

export function eventTasks(spec: BoothSpec, input: BoothInput, carbon: CarbonInput, lang: Lang): PlanTask[] {
  const t = (ar: string, en: string) => tr(lang, ar, en);
  const prod = Math.max(5, Math.round(spec.timelineDays || 14));
  const days = Math.max(1, input.eventDays);
  const ship = carbon.transport === "sea" ? 35 : carbon.transport === "air" ? 7 : carbon.distanceKm > 800 ? 10 : 4;
  const buildUp = Math.max(1, Math.ceil((input.width * input.depth) / 40));
  const hasSign = spec.elements.some((e) => e.type === "hanging_sign");
  const tall = spec.elements.some((e) => e.y + e.height > 4);
  const productionStart = -(prod + ship + buildUp + 3);
  const tasks: PlanTask[] = [
    { id: "manual", offset: Math.min(-90, productionStart - 30), phase: "before", title: t("حجز المساحة وقراءة دليل العارض", "Book the space and read the exhibitor manual"), detail: t("ارتفاعات مسموحة، مواعيد التركيب، الخدمات المطلوبة، وآخر ميعاد لكل طلب", "Height limits, build-up times, required services and every deadline") },
    { id: "approve", offset: productionStart - 14, phase: "before", title: t("اعتماد التصميم والميزانية", "Approve design and budget"), detail: t("استخدم رابط المراجعة لاعتماد العميل، وثبّت البديل المناسب", "Use the review link for client sign-off and lock the chosen variant") },
    { id: "services", offset: productionStart - 10, phase: "before", title: t("طلب خدمات المنظم (كهرباء، إنترنت، مياه)", "Order organiser services (power, internet, water)"), detail: t("الطلب بدري أرخص غالباً؛ استخدم حمل الكهرباء من تبويب التحليل", "Early-bird pricing is usually cheaper; use the power load from the Analysis tab") },
    ...(hasSign || tall ? [{ id: "approvals", offset: Math.min(-45, productionStart - 7), phase: "before" as Phase, title: t("تقديم الرسومات للموافقة الإنشائية والتعليق", "Submit drawings for structural and rigging approval"), detail: t("الواجهات وملف DXF من تبويب الملفات", "Elevations and DXF from the Files tab") }] : []),
    { id: "production", offset: productionStart, phase: "before", title: t(`بداية التصنيع (${prod} يوم)`, `Start production (${prod} days)`), detail: t("سلّم الورشة ملف ZIP الكامل: الموديل، الرسومات، قائمة الخامات", "Hand the workshop the full ZIP: model, drawings, bill of materials") },
    { id: "graphics", offset: productionStart + Math.round(prod / 2), phase: "before", title: t("اعتماد ملفات الطباعة النهائية", "Sign off final print files"), detail: t("ملفات SVG بالمقاس الحقيقي + أكواد QR", "Full-size SVG files + QR codes") },
    { id: "travel", offset: -30, phase: "before", title: t("حجز السفر والإقامة للفريق", "Book team travel and hotels"), detail: t("ولو فيه فريق محلي، ثبّت التعاقد", "If hiring local staff, confirm contracts") },
    { id: "promo", offset: -21, phase: "before", title: t("التسويق قبل المعرض", "Pre-show marketing"), detail: t("إيميل وسوشيال برقم البوث، وحجز مواعيد مسبقة مع العملاء المهمين", "Email and social posts with your booth number; pre-book meetings with key accounts") },
    { id: "qr", offset: -14, phase: "before", title: t("طباعة واختبار أكواد QR", "Print and test QR codes"), detail: t("امسح كل كود من 1–2 متر واتأكد إن النموذج بيفتح على الموبايل", "Scan each code from 1–2 m and check the form opens on mobile") },
    { id: "ship", offset: -(ship + buildUp + 1), phase: "before", title: t("شحن البوث", "Ship the booth"), detail: t(`الشحن ${carbon.transport === "sea" ? "البحري" : carbon.transport === "air" ? "الجوي" : "البري"} محتاج حوالي ${ship} يوم`, `${carbon.transport === "sea" ? "Sea" : carbon.transport === "air" ? "Air" : "Road"} freight takes about ${ship} days`) },
    { id: "training", offset: -5, phase: "before", title: t("تدريب الفريق", "Staff briefing"), detail: t("رسالة البوث في جملة، أسئلة تأهيل العميل، ومين بيسجّل البيانات", "One-line booth message, lead qualifying questions, who logs leads") },
    { id: "buildup", offset: -buildUp, phase: "before", title: t(`التركيب (${buildUp} يوم)`, `Build-up (${buildUp} day${buildUp > 1 ? "s" : ""})`), detail: t("اختبر الشاشات والإضاءة والكهرباء قبل الافتتاح", "Test screens, lighting and power before opening") },
    { id: "daily", offset: 0, phase: "during", title: t("مراجعة يومية للعملاء المحتملين", "Daily lead review"), detail: t("آخر كل يوم: عدد العملاء، الأسئلة المتكررة، والتعديلات لليوم التالي", "End of each day: lead count, common questions, tweaks for tomorrow") },
    { id: "dismantle", offset: days, phase: "after", title: t("الفك والشحن", "Dismantle and ship back"), detail: t("صوّر حالة القطع قبل التغليف عشان إعادة الاستخدام", "Photograph parts before packing for reuse") },
    { id: "thanks", offset: days + 1, phase: "after", title: t("رسالة شكر للعملاء المحتملين", "Thank-you message to leads"), detail: t("خلال 48 ساعة، مع المحتوى اللي طلبوه", "Within 48 hours, with the content they asked for") },
    { id: "handover", offset: days + 7, phase: "after", title: t("تسليم العملاء المؤهلين للمبيعات", "Hand qualified leads to sales"), detail: t("رتّبهم حسب الأولوية مع ملاحظات المحادثة", "Ranked by priority with conversation notes") },
    { id: "review", offset: days + 30, phase: "after", title: t("تقرير العائد الفعلي", "Actual ROI report"), detail: t("قارن الأرقام الفعلية بالمتوقع في حاسبة العائد", "Compare actuals against the ROI calculator") },
  ];
  return tasks.sort((a, b) => a.offset - b.offset);
}

/** تاريخ المهمة كـ Date (منتصف اليوم بتوقيت UTC لتفادي مشاكل المناطق الزمنية) */
export function taskDate(date: string, offset: number): Date | null {
  if (!date) return null;
  const d = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() + offset);
  return d;
}

export function offsetLabel(offset: number, lang: Lang) {
  const t = (ar: string, en: string) => tr(lang, ar, en);
  if (offset === 0) return t("يوم الافتتاح", "Opening day");
  const n = Math.abs(offset);
  return offset < 0 ? t(`قبل المعرض بـ ${n} يوم`, `${n} day${n > 1 ? "s" : ""} before`) : t(`بعد الافتتاح بـ ${n} يوم`, `${n} day${n > 1 ? "s" : ""} after opening`);
}

export const fmtDate = (d: Date, lang: Lang) => d.toLocaleDateString(localeOf(lang), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const icsEsc = (s: string) => s.replace(/[\\;,]/g, (m) => `\\${m}`).replace(/\r?\n/g, "\\n");
const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");

/** ملف تقويم .ics (أحداث يوم كامل) يتفتح في Google Calendar وOutlook وApple */
export function tasksIcs(tasks: PlanTask[], date: string, calName: string): string {
  const now = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Booth AI//Event plan//EN", "CALSCALE:GREGORIAN", `X-WR-CALNAME:${icsEsc(calName)}`];
  for (const tk of tasks) {
    const d = taskDate(date, tk.offset);
    if (!d) continue;
    const end = new Date(d);
    end.setUTCDate(end.getUTCDate() + 1);
    lines.push("BEGIN:VEVENT", `UID:${tk.id}-${ymd(d)}@booth-ai`, `DTSTAMP:${now}`, `DTSTART;VALUE=DATE:${ymd(d)}`, `DTEND;VALUE=DATE:${ymd(end)}`, `SUMMARY:${icsEsc(tk.title)}`, `DESCRIPTION:${icsEsc(tk.detail)}`, "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  // سطور ICS لازم تكون CRLF، وأقصى طول 75 بايت (بنطويها)
  return lines.map(fold).join("\r\n") + "\r\n";
}

function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = ch;
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out.join("\r\n ");
}

export function tasksCsv(tasks: PlanTask[], date: string, done: string[], lang: Lang): string {
  const t = (ar: string, en: string) => tr(lang, ar, en);
  const q = (s: string) => `"${s.replace(/"/g, '""').replace(/^[=+\-@\t\r]/, "'$&")}"`;
  const head = [t("الموعد", "Date"), t("التوقيت", "When"), t("المرحلة", "Phase"), t("المهمة", "Task"), t("التفاصيل", "Details"), t("تمت", "Done")];
  const ph = { before: t("قبل", "Before"), during: t("أثناء", "During"), after: t("بعد", "After") };
  const rows = tasks.map((tk) => {
    const d = taskDate(date, tk.offset);
    return [d ? d.toISOString().slice(0, 10) : "", offsetLabel(tk.offset, lang), ph[tk.phase], tk.title, tk.detail, done.includes(tk.id) ? "✓" : ""].map(q).join(",");
  });
  return "﻿" + [head.map(q).join(","), ...rows].join("\r\n");
}
