import type { BoothElement, BoothSpec, ElementType } from "./schema";
import { tr, type Lang } from "./i18n";

/* ------------------------------------------------------------------ */
/*  كتالوج الإيجار: قطع جاهزة بسعر يومي ثابت بدل التصنيع.                */
/*  العنصر المستأجر بيتعرف من الـ id (يبدأ بـ rent_<key>_).               */
/* ------------------------------------------------------------------ */

export interface RentalItem {
  key: string;
  type: ElementType;
  ar: string;
  en: string;
  /** سعر اليوم بالدولار (متوسط سوق الإيجار، قبل معامل السوق المحلي) */
  usdPerDay: number;
  icon: string;
  make: (spec: BoothSpec) => Omit<BoothElement, "id" | "x" | "z" | "label">;
}

const base = { rotationY: 0, text: "", graphic: false, shape: "box" as const, notes: "", y: 0 };

export const RENTALS: RentalItem[] = [
  { key: "counter", type: "counter", ar: "كاونتر معياري", en: "Modular counter", usdPerDay: 35, icon: "▭", make: (s) => ({ ...base, type: "counter", width: 1.0, depth: 0.5, height: 1.0, color: s.palette.secondary, material: "aluminum", graphic: true }) },
  { key: "stool", type: "chair", ar: "كرسي بار", en: "Bar stool", usdPerDay: 8, icon: "▢", make: () => ({ ...base, type: "chair", width: 0.42, depth: 0.42, height: 0.75, color: "#1a1a1a", material: "steel" }) },
  { key: "hightable", type: "table", ar: "طاولة عالية", en: "Cocktail table", usdPerDay: 15, icon: "◯", make: () => ({ ...base, type: "table", width: 0.7, depth: 0.7, height: 1.1, color: "#f5f5f5", material: "laminate_wood", shape: "cylinder" }) },
  { key: "sofa", type: "chair", ar: "كنبة استقبال", en: "Lounge sofa", usdPerDay: 40, icon: "▬", make: () => ({ ...base, type: "chair", width: 1.6, depth: 0.8, height: 0.8, color: "#d4d4d4", material: "fabric_tension" }) },
  { key: "screen65", type: "screen", ar: "شاشة 65\" على ستاند", en: '65" screen on stand', usdPerDay: 60, icon: "▣", make: () => ({ ...base, type: "screen", y: 1.0, width: 1.45, depth: 0.08, height: 0.83, color: "#111111", material: "led" }) },
  { key: "showcase", type: "shelf", ar: "فاترينة زجاج", en: "Glass showcase", usdPerDay: 30, icon: "◫", make: () => ({ ...base, type: "shelf", width: 0.6, depth: 0.6, height: 1.8, color: "#e8eef2", material: "glass" }) },
  { key: "backwall", type: "wall", ar: "حائط قماش بوب أب 3م", en: "3 m pop-up fabric wall", usdPerDay: 45, icon: "▭", make: (s) => ({ ...base, type: "wall", width: 3, depth: 0.3, height: Math.min(2.25, s.footprint.maxHeight), color: s.palette.primary, material: "fabric_tension", graphic: true }) },
  { key: "charging", type: "totem", ar: "محطة شحن موبايلات", en: "Phone charging station", usdPerDay: 20, icon: "⚡", make: (s) => ({ ...base, type: "totem", width: 0.4, depth: 0.4, height: 1.2, color: s.palette.accent, material: "acrylic", graphic: true }) },
  { key: "brochure", type: "brochure_stand", ar: "ستاند بروشورات", en: "Brochure rack", usdPerDay: 6, icon: "▤", make: () => ({ ...base, type: "brochure_stand", width: 0.3, depth: 0.35, height: 1.5, color: "#d4d4d4", material: "acrylic" }) },
  { key: "plant", type: "plant", ar: "نبات طبيعي كبير", en: "Large live plant", usdPerDay: 5, icon: "✿", make: () => ({ ...base, type: "plant", width: 0.6, depth: 0.6, height: 1.6, color: "#4f7a4f", material: "foliage", shape: "cylinder" }) },
];

const BY_KEY = new Map(RENTALS.map((r) => [r.key, r]));

export const isRental = (e: Pick<BoothElement, "id">) => e.id.startsWith("rent_");
export const rentalOf = (e: Pick<BoothElement, "id">): RentalItem | undefined => (isRental(e) ? BY_KEY.get(e.id.split("_")[1] ?? "") : undefined);
export const rentalLabel = (r: RentalItem, lang: Lang) => tr(lang, r.ar, r.en);
