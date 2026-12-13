import { z } from "zod";

/* ------------------------------------------------------------------ */
/*  خطة المعرض: أكواد QR، حاسبة العائد، الاستدامة، الجدول الزمني.        */
/*  بتتحفظ في المتصفح بس (localStorage) ومش بتتبعت في رابط المشاركة.    */
/* ------------------------------------------------------------------ */

export const TOUCH_KINDS = ["url", "whatsapp", "email", "vcard"] as const;
export const TOUCH_PLACES = ["counter", "totem", "print"] as const;
export const TRANSPORTS = ["truck", "sea", "air"] as const;
export const TRAVEL_MODES = ["flight", "car", "train", "local"] as const;
export const STRUCTURES = ["custom", "modular", "rented"] as const;

const num = (lo: number, hi: number, d: number) => z.number().catch(d).transform((v) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d));
const str = (max: number, d = "") => z.string().catch(d).transform((v) => v.slice(0, max));

export const TouchpointSchema = z.object({
  id: str(20).transform((v) => v.replace(/[^\w-]/g, "") || Math.random().toString(36).slice(2, 8)),
  label: str(60),
  kind: z.enum(TOUCH_KINDS).catch("url"),
  value: str(500),
  utm: z.boolean().catch(true),
  place: z.enum(TOUCH_PLACES).catch("print"),
});
export type Touchpoint = z.infer<typeof TouchpointSchema>;

export const RoiSchema = z.object({
  spaceRental: num(0, 1e9, 0),
  shipping: num(0, 1e9, 0),
  travel: num(0, 1e9, 0),
  staff: num(0, 1e9, 0),
  giveaways: num(0, 1e9, 0),
  marketing: num(0, 1e9, 0),
  visitorsPerDay: num(0, 100000, 150),
  engagementPct: num(0, 100, 30),
  leadPct: num(0, 100, 40),
  closePct: num(0, 100, 10),
  /** 0 = تلقائي (يتحسب من تكلفة البوث) */
  dealValue: num(0, 1e10, 0),
});

export const CarbonSchema = z.object({
  structure: z.enum(STRUCTURES).catch("custom"),
  /** عدد المعارض اللي الهيكل هيتستخدم فيها */
  reuse: num(1, 50, 1),
  transport: z.enum(TRANSPORTS).catch("truck"),
  distanceKm: num(0, 40000, 300),
  staff: num(0, 200, 4),
  travelMode: z.enum(TRAVEL_MODES).catch("local"),
  travelKm: num(0, 40000, 0),
  hoursPerDay: num(1, 24, 9),
});

export const EventPlanSchema = z.object({
  /** تاريخ أول يوم في المعرض YYYY-MM-DD أو فاضي */
  date: str(10).transform((v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : "")),
  booth: str(20),
  touchpoints: z.array(TouchpointSchema).max(8).catch([]),
  showQrOnBooth: z.boolean().catch(true),
  roi: z.unknown().transform((v) => RoiSchema.parse(v && typeof v === "object" ? v : {})),
  carbon: z.unknown().transform((v) => CarbonSchema.parse(v && typeof v === "object" ? v : {})),
  done: z.array(str(40)).max(100).catch([]),
});
export type EventPlan = z.infer<typeof EventPlanSchema>;
export type RoiInput = EventPlan["roi"];
export type CarbonInput = EventPlan["carbon"];

export function defaultEventPlan(lang: "ar" | "en" = "ar"): EventPlan {
  const p = EventPlanSchema.parse({ date: "", booth: "", touchpoints: [], showQrOnBooth: true, roi: {}, carbon: {}, done: [] });
  p.touchpoints = [
    { id: "lead", label: lang === "en" ? "Get a quote" : "اطلب عرض سعر", kind: "whatsapp", value: "", utm: true, place: "counter" },
    { id: "site", label: lang === "en" ? "Product catalogue" : "كتالوج المنتجات", kind: "url", value: "", utm: true, place: "totem" },
  ];
  return p;
}

/** يفحص أي خطة جاية من التخزين المحلي */
export function safeEventPlan(raw: unknown, lang: "ar" | "en" = "ar"): EventPlan {
  if (!raw || typeof raw !== "object") return defaultEventPlan(lang);
  const r = EventPlanSchema.safeParse(raw);
  return r.success ? r.data : defaultEventPlan(lang);
}
