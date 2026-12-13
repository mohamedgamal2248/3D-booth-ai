import type { CarbonInput } from "./event";
import { tr, type Lang } from "./i18n";
import type { BoothElement, BoothSpec } from "./schema";
import { isRental } from "./rentals";

/* ------------------------------------------------------------------ */
/*  تقدير البصمة الكربونية للبوث (kg CO₂e). أرقام تقريبية للمقارنة       */
/*  بين الخيارات، مش شهادة رسمية. المصادر: متوسطات قواعد بيانات المواد    */
/*  (ICE / DEFRA) لعوامل الانبعاث، ومعدلات النقل والسفر الشائعة.          */
/* ------------------------------------------------------------------ */

/** كجم CO₂e لكل كجم مادة */
const MAT_FACTOR: Record<string, number> = {
  mdf_painted: 0.9,
  wood_veneer: 0.7,
  aluminum: 8.6,
  glass: 1.4,
  acrylic: 6.0,
  fabric_tension: 5.5,
  carpet: 4.0,
  vinyl_floor: 3.2,
  laminate_wood: 1.0,
  steel: 1.9,
  pvc_print: 3.0,
  foliage: 0.3,
  led: 15,
};
/** وزن الألواح كجم/م² حسب الخامة */
const PANEL_KG_M2: Record<string, number> = {
  mdf_painted: 15,
  wood_veneer: 15,
  aluminum: 6,
  glass: 25,
  acrylic: 7,
  fabric_tension: 3,
  laminate_wood: 12,
  steel: 25,
  pvc_print: 2,
  led: 12,
  carpet: 2.5,
  vinyl_floor: 4,
  foliage: 8,
};
const TRANSPORT_KG_TKM = { truck: 0.105, sea: 0.016, air: 0.6 } as const;
const TRAVEL_KG_PKM = { flight: 0.15, car: 0.12, train: 0.04, local: 0 } as const;
const GRID_KG_KWH = 0.45;

/** وزن تقريبي للعنصر بالكيلو */
export function elementMassKg(e: BoothElement): number {
  const k = PANEL_KG_M2[e.material] ?? 10;
  const { width: w, depth: d, height: h } = e;
  switch (e.type) {
    case "platform":
      return w * d * ((PANEL_KG_M2[e.material] ?? 2.5) + (h >= 0.05 ? 22 : 0));
    case "wall":
    case "header_fascia":
    case "lightbox":
      return w * h * k;
    case "storage_room":
      return 2 * (w + d) * h * k;
    case "totem":
    case "column":
      return 2 * (w + d) * h * Math.min(k, 8) + 5;
    case "counter":
      return Math.max(30, w * d * h * 60);
    case "shelf":
      return 25 * Math.max(0.5, w);
    case "table":
      return 20;
    case "chair":
      return 6;
    case "screen":
      return Math.max(8, w * h * 25);
    case "hanging_sign": {
      const perim = e.shape === "cylinder" || e.shape === "ring" ? Math.PI * w : 2 * (w + d);
      return perim * h * 2 + 12;
    }
    case "plant":
      return 8;
    case "spotlight":
      return 1.5;
    case "brochure_stand":
      return 5;
    default:
      return w * d * h * 40;
  }
}

/** العناصر اللي غالباً بتتأجر (الشاشات والأثاث والنباتات) */
const RENT_TYPES = new Set(["screen", "table", "chair", "plant"]);

export interface CarbonResult {
  total: number;
  perM2: number;
  massKg: number;
  parts: { key: "materials" | "transport" | "travel" | "energy" | "waste"; kg: number }[];
  grade: "A" | "B" | "C" | "D" | "E";
  kwh: number;
  powerKw: number;
}

export function powerKw(spec: BoothSpec): number {
  let kw = 0;
  const area = spec.footprint.width * spec.footprint.depth;
  for (const e of spec.elements) {
    if (e.type === "screen") kw += Math.max(0.08, e.width * e.height * 0.25);
    else if (e.type === "spotlight") kw += 0.03;
    else if (e.type === "lightbox") kw += e.width * e.height * 0.08;
    else if (e.type === "counter" || e.type === "shelf") kw += 0.03;
  }
  return Math.round((kw + area * 0.015 + 0.5) * 10) / 10; // + إضاءة عامة ومخارج (شحن، لابتوب، ماكينة قهوة صغيرة)
}

export function estimateCarbon(spec: BoothSpec, c: CarbonInput, days: number): CarbonResult {
  let materials = 0;
  let mass = 0;
  let waste = 0;
  const lifeUses = c.structure === "modular" ? Math.max(c.reuse, 10) : c.reuse;
  for (const e of spec.elements) {
    const m = elementMassKg(e);
    mass += m;
    const f = MAT_FACTOR[e.material] ?? 1;
    const rented = isRental(e) || RENT_TYPES.has(e.type) || c.structure === "rented";
    // المستأجر: بنحسب جزء صغير من عمره (10%)؛ المصنّع: موزّع على عدد مرات الاستخدام
    const share = rented ? 0.1 : 1 / lifeUses;
    materials += m * f * share;
    if (!rented) waste += (m * 0.15) / lifeUses; // معالجة ودفن المخلفات في آخر عمره
  }
  const tonnes = mass / 1000;
  const transport = tonnes * c.distanceKm * TRANSPORT_KG_TKM[c.transport] * 2; // ذهاب وعودة
  const travel = c.staff * c.travelKm * TRAVEL_KG_PKM[c.travelMode] * 2;
  const kw = powerKw(spec);
  const kwh = kw * c.hoursPerDay * days * 0.7; // متوسط تحميل 70%
  const energy = kwh * GRID_KG_KWH;
  const parts: CarbonResult["parts"] = [
    { key: "materials", kg: materials },
    { key: "transport", kg: transport },
    { key: "travel", kg: travel },
    { key: "energy", kg: energy },
    { key: "waste", kg: waste },
  ].map((p) => ({ key: p.key as CarbonResult["parts"][number]["key"], kg: Math.round(p.kg) }));
  const total = parts.reduce((s, p) => s + p.kg, 0);
  const area = Math.max(1, spec.footprint.width * spec.footprint.depth);
  // التقييم على البوث نفسه (من غير سفر الفريق) عشان يقارن تصميمات ببعض
  const boothOnly = (total - parts[2].kg) / area;
  const grade = boothOnly <= 25 ? "A" : boothOnly <= 50 ? "B" : boothOnly <= 90 ? "C" : boothOnly <= 150 ? "D" : "E";
  return { total, perM2: Math.round(boothOnly), massKg: Math.round(mass), parts, grade, kwh: Math.round(kwh), powerKw: kw };
}

export interface CarbonTip {
  text: string;
  saveKg: number;
  patch?: Partial<CarbonInput>;
}

/** اقتراحات بتوفير محسوب فعلاً (بنعيد الحساب بالخيار البديل) */
export function carbonTips(spec: BoothSpec, c: CarbonInput, days: number, lang: Lang): CarbonTip[] {
  const t = (ar: string, en: string) => tr(lang, ar, en);
  const base = estimateCarbon(spec, c, days).total;
  const tips: CarbonTip[] = [];
  const tryPatch = (patch: Partial<CarbonInput>, text: string) => {
    const save = base - estimateCarbon(spec, { ...c, ...patch }, days).total;
    if (save > 5) tips.push({ text, saveKg: Math.round(save), patch });
  };
  if (c.structure === "custom") tryPatch({ structure: "modular" }, t("استخدم نظام هيكل معياري (Modular) يتفك ويتركّب في معارض جاية", "Use a modular system that can be rebuilt at future shows"));
  if (c.structure === "custom" && c.reuse < 3) tryPatch({ reuse: 3 }, t("صمّم الهيكل عشان يتستخدم في 3 معارض على الأقل", "Design the structure to be reused at 3 or more shows"));
  if (c.transport === "air") tryPatch({ transport: "sea" }, t("اشحن بحري بدل الجوي (ابدأ الشحن بدري)", "Ship by sea instead of air (ship earlier)"));
  if (c.travelMode === "flight" && c.travelKm < 800) tryPatch({ travelMode: "train" }, t("المسافة قصيرة: القطر أو العربية أوفر من الطيران", "Short distance: train or car beats flying"));
  if (c.staff > 3) tryPatch({ staff: Math.max(2, c.staff - 2) }, t("فريق محلي في البلد المضيفة بدل سفر الفريق كله", "Hire local staff instead of flying the whole team"));
  if (spec.elements.some((e) => e.type === "platform" && e.material === "carpet")) tips.push({ text: t("موكيت قابل لإعادة التدوير أو أرضية بلاطات تتستخدم تاني بدل موكيت يترمي بعد المعرض", "Recyclable carpet tiles or reusable flooring instead of single-use carpet"), saveKg: 0 });
  if (spec.elements.some((e) => e.material === "pvc_print")) tips.push({ text: t("اطبع على قماش SEG بدل PVC: أخف وبيتغسل ويتستخدم تاني", "Print on SEG fabric instead of PVC: lighter, washable and reusable"), saveKg: 0 });
  return tips.sort((a, b) => b.saveKg - a.saveKg);
}
