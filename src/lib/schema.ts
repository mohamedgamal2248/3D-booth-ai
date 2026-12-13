import { z } from "zod";

/* ------------------------------------------------------------------ */
/*  مدخلات المستخدم (Form input)                                       */
/* ------------------------------------------------------------------ */

export const BOOTH_TYPES = ["inline", "corner", "peninsula", "island"] as const;
export const FEATURES = [
  "reception_counter",
  "screens",
  "storage_room",
  "meeting_area",
  "product_shelves",
  "hanging_sign",
  "lightbox",
  "raised_floor",
  "plants",
  "brochure_stand",
  "totem",
  "spotlights",
] as const;
export const STYLES = ["modern", "minimal", "luxury", "tech", "natural", "industrial"] as const;
export const TIERS = ["economy", "balanced", "premium"] as const;
export type Tier = (typeof TIERS)[number];

export const BoothInputSchema = z.object({
  companyName: z.string().min(1).max(80),
  tagline: z.string().max(120).default(""),
  industry: z.string().max(80).default(""),
  colors: z.object({
    primary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    secondary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  }),
  width: z.number().min(2).max(30), // X بالمتر
  depth: z.number().min(2).max(30), // Z بالمتر
  height: z.number().min(2.2).max(8), // أقصى ارتفاع مسموح
  boothType: z.enum(BOOTH_TYPES),
  style: z.enum(STYLES),
  tier: z.enum(TIERS).default("balanced"), // مستوى التشطيب والميزانية
  features: z.array(z.enum(FEATURES)).default([]),
  screensCount: z.number().int().min(0).max(8).default(1),
  visitorsCapacity: z.number().int().min(0).max(200).default(10),
  country: z.string().max(60).default("Egypt"),
  city: z.string().max(60).default(""),
  eventName: z.string().max(120).default(""),
  eventDays: z.number().int().min(1).max(30).default(3),
  budget: z.number().min(0).default(0),
  currency: z.string().max(5).default(""),
  notes: z.string().max(2000).default(""),
  lang: z.enum(["ar", "en"]).default("ar"), // لغة النصوص الناتجة (أسماء العناصر، الوصف، التكلفة)
});
export type BoothInput = z.infer<typeof BoothInputSchema>;

/* ------------------------------------------------------------------ */
/*  مواصفات البوث الناتجة (Booth spec)                                 */
/*  نظام الإحداثيات: المتر، مركز الأرضية (0,0)، X عرض، Z عمق،          */
/*  الممر الأمامي في اتجاه +Z، Y لأعلى.                                 */
/* ------------------------------------------------------------------ */

export const ELEMENT_TYPES = [
  "platform",
  "wall",
  "counter",
  "screen",
  "hanging_sign",
  "shelf",
  "table",
  "chair",
  "storage_room",
  "lightbox",
  "plant",
  "spotlight",
  "totem",
  "brochure_stand",
  "column",
  "header_fascia",
] as const;
export type ElementType = (typeof ELEMENT_TYPES)[number];

export const MATERIALS = [
  "mdf_painted",
  "wood_veneer",
  "aluminum",
  "glass",
  "acrylic",
  "fabric_tension",
  "carpet",
  "vinyl_floor",
  "laminate_wood",
  "steel",
  "pvc_print",
  "foliage",
  "led",
] as const;

export const ElementSchema = z.object({
  id: z.string(),
  type: z.enum(ELEMENT_TYPES),
  label: z.string().describe("اسم وصفي قصير بالعربي"),
  x: z.number().describe("مركز العنصر على محور X بالمتر"),
  z: z.number().describe("مركز العنصر على محور Z بالمتر (+Z ناحية الممر)"),
  y: z.number().describe("ارتفاع قاعدة العنصر عن الأرض بالمتر"),
  width: z.number().describe("البعد على X المحلي بالمتر"),
  depth: z.number().describe("البعد على Z المحلي بالمتر"),
  height: z.number().describe("الارتفاع بالمتر"),
  rotationY: z.number().describe("الدوران حول Y بالدرجات"),
  color: z.string().describe("لون hex مثل #1f6feb"),
  material: z.enum(MATERIALS),
  text: z.string().describe("نص يُطبع على العنصر (اسم الشركة/شعار)، أو فارغ"),
  graphic: z.boolean().describe("هل عليه جرافيك مطبوع يحتاج ملف طباعة"),
  shape: z.enum(["box", "cylinder", "ring", "square_ring"]).describe("الشكل الأساسي"),
  notes: z.string().describe("ملاحظات تصنيع/تركيب"),
});
export type BoothElement = z.infer<typeof ElementSchema>;

export const CostItemSchema = z.object({
  category: z.enum([
    "structure",
    "flooring",
    "graphics",
    "furniture",
    "av_equipment",
    "lighting",
    "electrical",
    "labor",
    "logistics",
    "design",
    "space_rental",
    "other",
  ]),
  item: z.string(),
  specification: z.string(),
  quantity: z.number(),
  unit: z.string(),
  unitPrice: z.number(),
  total: z.number(),
  purchaseType: z.enum(["buy", "rent", "service"]),
  source: z.string().describe("مصدر السعر (رابط أو 'تقدير')"),
});
export type CostItem = z.infer<typeof CostItemSchema>;

export const BoothSpecSchema = z.object({
  title: z.string(),
  conceptSummary: z.string().describe("وصف الفكرة التصميمية بالعربي في فقرة"),
  footprint: z.object({ width: z.number(), depth: z.number(), maxHeight: z.number() }),
  openSides: z.array(z.enum(["front", "back", "left", "right"])),
  palette: z.object({
    primary: z.string(),
    secondary: z.string(),
    accent: z.string(),
    neutral: z.string(),
  }),
  elements: z.array(ElementSchema),
  cost: z.object({
    currency: z.string(),
    items: z.array(CostItemSchema),
    subtotal: z.number(),
    contingencyPercent: z.number(),
    taxPercent: z.number(),
    total: z.number(),
    assumptions: z.array(z.string()),
  }),
  fabricationNotes: z.array(z.string()),
  timelineDays: z.number(),
});
export type BoothSpec = z.infer<typeof BoothSpecSchema>;

export type GenerationSource = "ai" | "rules";

export interface GenerationResult {
  spec: BoothSpec;
  source: GenerationSource;
  provider?: "claude" | "meta" | "custom";
  model?: string;
  warnings: string[];
  research: { title: string; url: string }[];
}
