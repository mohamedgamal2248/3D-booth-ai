import type { BoothElement, BoothSpec, ElementType } from "./schema";
import type { Lang } from "./i18n";

/** مكتبة العناصر الجاهزة للإضافة اليدوية (مقاسات قياسية في المعارض) */
export interface LibraryItem {
  type: ElementType;
  label: string;
  icon: string;
  make: (spec: BoothSpec, brand: string) => Omit<BoothElement, "id" | "x" | "z">;
}

const base = { rotationY: 0, text: "", graphic: false, shape: "box" as const, notes: "" };

export const LIBRARY: LibraryItem[] = [
  { type: "counter", label: "كاونتر", icon: "▭", make: (s, b) => ({ ...base, type: "counter", label: "كاونتر", y: 0, width: 1.8, depth: 0.6, height: 1.05, color: s.palette.primary, material: "mdf_painted", text: b, graphic: true }) },
  { type: "screen", label: "شاشة 55\"", icon: "▣", make: () => ({ ...base, type: "screen", label: "شاشة 55 بوصة", y: 1.2, width: 1.23, depth: 0.08, height: 0.71, color: "#111111", material: "led" }) },
  { type: "table", label: "طاولة", icon: "◯", make: () => ({ ...base, type: "table", label: "طاولة اجتماعات", y: 0, width: 0.9, depth: 0.9, height: 0.75, color: "#f5f5f5", material: "mdf_painted", shape: "cylinder" }) },
  { type: "chair", label: "كرسي", icon: "▢", make: () => ({ ...base, type: "chair", label: "كرسي", y: 0, width: 0.5, depth: 0.5, height: 0.85, color: "#e5e5e5", material: "aluminum" }) },
  { type: "shelf", label: "رف عرض", icon: "☰", make: (s) => ({ ...base, type: "shelf", label: "رف عرض منتجات", y: 0, width: 1.2, depth: 0.4, height: 2, color: s.palette.secondary, material: "mdf_painted" }) },
  { type: "totem", label: "توتم", icon: "▯", make: (s, b) => ({ ...base, type: "totem", label: "توتم", y: 0, width: 0.6, depth: 0.6, height: Math.min(2.5, s.footprint.maxHeight), color: s.palette.primary, material: "fabric_tension", text: b, graphic: true }) },
  { type: "lightbox", label: "لايت بوكس", icon: "◫", make: (s) => ({ ...base, type: "lightbox", label: "لايت بوكس", y: 0.9, width: 1, depth: 0.1, height: 1.5, color: s.palette.accent, material: "fabric_tension", graphic: true }) },
  { type: "brochure_stand", label: "بروشورات", icon: "▤", make: () => ({ ...base, type: "brochure_stand", label: "ستاند بروشورات", y: 0, width: 0.3, depth: 0.35, height: 1.5, color: "#d4d4d4", material: "acrylic" }) },
  { type: "plant", label: "نبات", icon: "✿", make: () => ({ ...base, type: "plant", label: "نبات زينة", y: 0, width: 0.5, depth: 0.5, height: 1.4, color: "#4f7a4f", material: "foliage", shape: "cylinder" }) },
  { type: "storage_room", label: "غرفة تخزين", icon: "▥", make: (s) => ({ ...base, type: "storage_room", label: "غرفة تخزين", y: 0, width: 1.2, depth: 1, height: Math.min(2.5, s.footprint.maxHeight), color: s.palette.neutral, material: "mdf_painted", notes: "باب 80 سم بقفل" }) },
  { type: "wall", label: "حائط", icon: "▬", make: (s) => ({ ...base, type: "wall", label: "حائط فاصل", y: 0, width: 2, depth: 0.1, height: Math.min(2.5, s.footprint.maxHeight), color: s.palette.neutral, material: "mdf_painted" }) },
  { type: "column", label: "عمود", icon: "▮", make: (s) => ({ ...base, type: "column", label: "عمود", y: 0, width: 0.4, depth: 0.4, height: Math.min(3, s.footprint.maxHeight), color: s.palette.primary, material: "aluminum" }) },
  { type: "spotlight", label: "سبوت لايت", icon: "✦", make: (s) => ({ ...base, type: "spotlight", label: "سبوت لايت", y: Math.max(0, Math.min(3.2, s.footprint.maxHeight) - 0.15), width: 0.12, depth: 0.12, height: 0.12, color: "#222222", material: "led" }) },
];

/** أسماء العناصر بالإنجليزي: [اسم الزرار، اسم العنصر، ملاحظات] */
const LIBRARY_EN: Partial<Record<ElementType, [string, string, string?]>> = {
  counter: ["Counter", "Counter"],
  screen: ['55" screen', '55" screen'],
  table: ["Table", "Meeting table"],
  chair: ["Chair", "Chair"],
  shelf: ["Display shelf", "Product display shelf"],
  totem: ["Totem", "Totem"],
  lightbox: ["Lightbox", "Lightbox"],
  brochure_stand: ["Brochures", "Brochure stand"],
  plant: ["Plant", "Decor plant"],
  storage_room: ["Storage room", "Storage room", "80 cm lockable door"],
  wall: ["Wall", "Partition wall"],
  column: ["Column", "Column"],
  spotlight: ["Spotlight", "Spotlight"],
};

/** المكتبة باللغة المطلوبة (نفس شكل LIBRARY) */
export function library(lang: Lang = "ar"): LibraryItem[] {
  if (lang !== "en") return LIBRARY;
  return LIBRARY.map((it) => {
    const en = LIBRARY_EN[it.type];
    if (!en) return it;
    return {
      ...it,
      label: en[0],
      make: (s: BoothSpec, b: string) => {
        const el = it.make(s, b);
        return { ...el, label: en[1], notes: el.notes ? en[2] ?? el.notes : el.notes };
      },
    };
  });
}
