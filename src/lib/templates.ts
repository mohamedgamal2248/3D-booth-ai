import type { BoothInput } from "./schema";
import type { Lang } from "./i18n";

/** قوالب بداية سريعة حسب المجال: بتملا البيانات بقيم مناسبة والمستخدم يعدّل */
export interface Template {
  id: string;
  label: string;
  desc: string;
  patch: Partial<BoothInput>;
}

export const TEMPLATES: Template[] = [
  {
    id: "realestate",
    label: "عقارات فاخرة",
    desc: "ماكيت مشروع، اجتماعات، يافطة معلقة",
    patch: { industry: "تطوير عقاري", style: "luxury", tier: "premium", boothType: "island", width: 8, depth: 8, height: 5, colors: { primary: "#1c1c1e", secondary: "#f4efe6", accent: "#b8945a" }, features: ["reception_counter", "screens", "meeting_area", "hanging_sign", "raised_floor", "spotlights", "plants", "storage_room"], screensCount: 2, visitorsCapacity: 20, notes: "مساحة في المنتصف لماكيت المشروع" },
  },
  {
    id: "tech",
    label: "تقنية / SaaS",
    desc: "شاشات ديمو، كاونتر، لايت بوكس",
    patch: { industry: "تكنولوجيا", style: "tech", tier: "balanced", boothType: "corner", width: 6, depth: 4, height: 4, colors: { primary: "#0a0a0a", secondary: "#f5f5f5", accent: "#3b82f6" }, features: ["reception_counter", "screens", "lightbox", "brochure_stand", "spotlights", "storage_room"], screensCount: 3, visitorsCapacity: 15, notes: "نقاط ديمو للمنتج على الشاشات" },
  },
  {
    id: "food",
    label: "أغذية ومشروبات",
    desc: "أرفف منتجات، كاونتر تذوق",
    patch: { industry: "أغذية ومشروبات", style: "natural", tier: "balanced", boothType: "peninsula", width: 6, depth: 6, height: 4, colors: { primary: "#2f5d3a", secondary: "#fbf7ef", accent: "#e0a43b" }, features: ["reception_counter", "product_shelves", "storage_room", "plants", "lightbox", "spotlights"], screensCount: 1, visitorsCapacity: 18, notes: "كاونتر تذوق وأرفف لعرض المنتجات" },
  },
  {
    id: "health",
    label: "طبي وأدوية",
    desc: "اجتماعات خاصة، شاشات، هوية نظيفة",
    patch: { industry: "رعاية صحية", style: "minimal", tier: "balanced", boothType: "corner", width: 6, depth: 5, height: 4, colors: { primary: "#0b6e4f", secondary: "#ffffff", accent: "#7fb069" }, features: ["reception_counter", "screens", "meeting_area", "storage_room", "brochure_stand", "spotlights"], screensCount: 2, visitorsCapacity: 12 },
  },
  {
    id: "auto",
    label: "سيارات",
    desc: "مساحة عرض مفتوحة، أرضية مرفوعة",
    patch: { industry: "سيارات", style: "industrial", tier: "premium", boothType: "island", width: 10, depth: 8, height: 6, colors: { primary: "#111111", secondary: "#e9e9e9", accent: "#c1121f" }, features: ["reception_counter", "screens", "hanging_sign", "raised_floor", "spotlights", "totem", "meeting_area"], screensCount: 2, visitorsCapacity: 30, notes: "مساحة فاضية في المنتصف لعرض سيارة 4.8×1.9 م" },
  },
  {
    id: "startup",
    label: "ستارت أب اقتصادي",
    desc: "3×3 داخلي بأقل تكلفة",
    patch: { industry: "ستارت أب", style: "modern", tier: "economy", boothType: "inline", width: 3, depth: 3, height: 2.5, colors: { primary: "#111111", secondary: "#f5f5f5", accent: "#8a8a8a" }, features: ["reception_counter", "screens", "brochure_stand"], screensCount: 1, visitorsCapacity: 6 },
  },
];

/** النصوص الإنجليزية لكل قالب (الأرقام والألوان زي ما هي) */
const TEMPLATE_EN: Record<string, { label: string; desc: string; industry: string; notes?: string }> = {
  realestate: { label: "Luxury real estate", desc: "Project model, meetings, hanging sign", industry: "Real estate development", notes: "Space in the centre for the project model" },
  tech: { label: "Tech / SaaS", desc: "Demo screens, counter, lightbox", industry: "Technology", notes: "Product demo points on the screens" },
  food: { label: "Food & beverage", desc: "Product shelves, tasting counter", industry: "Food & beverage", notes: "Tasting counter and shelves to display products" },
  health: { label: "Healthcare & pharma", desc: "Private meetings, screens, clean identity", industry: "Healthcare" },
  auto: { label: "Automotive", desc: "Open display area, raised floor", industry: "Automotive", notes: "Empty space in the centre to display a 4.8×1.9 m car" },
  startup: { label: "Budget startup", desc: "3×3 inline at the lowest cost", industry: "Startup" },
};

/** القوالب باللغة المطلوبة (نفس شكل TEMPLATES) */
export function templates(lang: Lang = "ar"): Template[] {
  if (lang !== "en") return TEMPLATES;
  return TEMPLATES.map((t) => {
    const en = TEMPLATE_EN[t.id];
    if (!en) return t;
    const patch: Partial<BoothInput> = { ...t.patch, industry: en.industry };
    if (t.patch.notes !== undefined) patch.notes = en.notes ?? "";
    return { ...t, label: en.label, desc: en.desc, patch };
  });
}
