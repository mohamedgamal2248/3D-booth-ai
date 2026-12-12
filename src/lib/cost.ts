import type { BoothElement, BoothInput, BoothSpec, CostItem } from "./schema";

/**
 * محرك التكلفة المحلي: أسعار أساسية بالدولار لسوق المعارض (بناء مخصص)،
 * مضروبة في معامل السوق المحلي وسعر الصرف. يُستخدم كخطة بديلة لما الـ AI
 * مش متاح، وكمرجع للتحقق من أرقام الـ AI.
 */

interface Region {
  currency: string;
  fx: number; // وحدات العملة المحلية لكل 1 دولار (تقريبي)
  factor: number; // معامل تكلفة السوق مقارنة بالمتوسط
  vat: number;
}

const REGIONS: Record<string, Region> = {
  egypt: { currency: "EGP", fx: 50, factor: 0.45, vat: 14 },
  "saudi arabia": { currency: "SAR", fx: 3.75, factor: 1.0, vat: 15 },
  uae: { currency: "AED", fx: 3.67, factor: 1.1, vat: 5 },
  qatar: { currency: "QAR", fx: 3.64, factor: 1.1, vat: 0 },
  kuwait: { currency: "KWD", fx: 0.31, factor: 1.0, vat: 0 },
  bahrain: { currency: "BHD", fx: 0.376, factor: 0.95, vat: 10 },
  oman: { currency: "OMR", fx: 0.385, factor: 0.9, vat: 5 },
  jordan: { currency: "JOD", fx: 0.71, factor: 0.7, vat: 16 },
  morocco: { currency: "MAD", fx: 10, factor: 0.6, vat: 20 },
  turkey: { currency: "TRY", fx: 42, factor: 0.6, vat: 20 },
  usa: { currency: "USD", fx: 1, factor: 1.45, vat: 0 },
  uk: { currency: "GBP", fx: 0.79, factor: 1.35, vat: 20 },
  germany: { currency: "EUR", fx: 0.92, factor: 1.3, vat: 19 },
  france: { currency: "EUR", fx: 0.92, factor: 1.3, vat: 20 },
  spain: { currency: "EUR", fx: 0.92, factor: 1.1, vat: 21 },
  italy: { currency: "EUR", fx: 0.92, factor: 1.15, vat: 22 },
};

const ALIASES: Record<string, string> = {
  مصر: "egypt",
  السعودية: "saudi arabia",
  "المملكة العربية السعودية": "saudi arabia",
  ksa: "saudi arabia",
  saudi: "saudi arabia",
  الإمارات: "uae",
  الامارات: "uae",
  "united arab emirates": "uae",
  dubai: "uae",
  دبي: "uae",
  قطر: "qatar",
  الكويت: "kuwait",
  البحرين: "bahrain",
  عمان: "oman",
  "سلطنة عمان": "oman",
  الأردن: "jordan",
  الاردن: "jordan",
  المغرب: "morocco",
  تركيا: "turkey",
  "united states": "usa",
  us: "usa",
  أمريكا: "usa",
  "united kingdom": "uk",
  بريطانيا: "uk",
  ألمانيا: "germany",
  المانيا: "germany",
  فرنسا: "france",
  إسبانيا: "spain",
  إيطاليا: "italy",
};

const DEFAULT_REGION: Region = { currency: "USD", fx: 1, factor: 1, vat: 0 };

export function regionFor(country: string): Region & { key: string } {
  const k = country.trim().toLowerCase();
  const key = REGIONS[k] ? k : ALIASES[k] ?? ALIASES[country.trim()] ?? "";
  return { key, ...(REGIONS[key] ?? DEFAULT_REGION) };
}

/** أسعار أساسية بالدولار (متوسط سوق) */
const BASE = {
  raisedFloorM2: 35,
  carpetM2: 12,
  vinylM2: 18,
  laminateM2: 28,
  wallM2: { mdf_painted: 85, fabric_tension: 120, wood_veneer: 140, glass: 210, aluminum: 110, default: 95 },
  printM2: 18,
  counter: 650,
  screenRentPerDayPerInch: 1.3,
  hangingSignM2: 95,
  rigging: 450,
  shelf: 220,
  tableRentDay: 15,
  chairRentDay: 6,
  storageM2Floor: 140,
  storageDoor: 160,
  lightboxM2: 280,
  plant: 45,
  spotlight: 35,
  totem: 380,
  brochure: 90,
  column: 180,
  fasciaPerM: 120,
  electricalM2: 9,
  installM2: 30,
  logisticsFlat: 600,
  logisticsM2: 10,
  designPercent: 0.08,
};

const r2 = (n: number) => Math.round(n * 100) / 100;

function floorPrice(material: string) {
  if (material === "vinyl_floor") return BASE.vinylM2;
  if (material === "laminate_wood") return BASE.laminateM2;
  return BASE.carpetM2;
}

/** يبني قائمة التكلفة (BOM) من عناصر البوث */
export function estimateCost(
  elements: BoothElement[],
  input: Pick<BoothInput, "width" | "depth" | "country" | "eventDays" | "currency">,
): BoothSpec["cost"] {
  const reg = regionFor(input.country);
  const currency = input.currency || reg.currency;
  const fx = currency === reg.currency ? reg.fx : currency === "USD" ? 1 : reg.fx;
  const p = (usd: number) => r2(usd * reg.factor * fx);
  const area = input.width * input.depth;
  const days = input.eventDays;
  const items: CostItem[] = [];
  const add = (
    category: CostItem["category"],
    item: string,
    specification: string,
    quantity: number,
    unit: string,
    unitPriceUsd: number,
    purchaseType: CostItem["purchaseType"] = "buy",
  ) => {
    const q = r2(quantity);
    if (q <= 0) return;
    const unitPrice = p(unitPriceUsd);
    items.push({ category, item, specification, quantity: q, unit, unitPrice, total: r2(q * unitPrice), purchaseType, source: "تقدير محلي (متوسط سوق المعارض)" });
  };

  const by = (t: BoothElement["type"]) => elements.filter((e) => e.type === t);

  for (const e of by("platform")) {
    const a = e.width * e.depth;
    if (e.height >= 0.05) add("flooring", "أرضية مرفوعة (Platform)", `${e.width}×${e.depth} م، ارتفاع ${Math.round(e.height * 100)} سم، هيكل خشبي/معدني`, a, "م²", BASE.raisedFloorM2);
    const fl = e.material === "vinyl_floor" ? "فينيل" : e.material === "laminate_wood" ? "باركيه HDF" : "موكيت معارض";
    add("flooring", `تشطيب أرضية: ${fl}`, `${fl} مع تركيب`, a, "م²", floorPrice(e.material));
  }

  let graphicM2 = 0;
  for (const e of by("wall")) {
    const a = e.width * e.height;
    const mat = e.material as keyof typeof BASE.wallM2;
    add("structure", `حائط: ${e.label}`, `${e.width}×${e.height} م، سُمك ${Math.round(e.depth * 100)} سم، ${e.material}`, a, "م²", BASE.wallM2[mat] ?? BASE.wallM2.default);
    if (e.graphic) graphicM2 += a;
  }
  for (const e of by("header_fascia")) {
    add("structure", "لوحة هيدر (Fascia)", `${e.width} م طول × ${e.height} م`, e.width, "م طولي", BASE.fasciaPerM);
    if (e.graphic) graphicM2 += e.width * e.height;
  }
  for (const e of by("storage_room")) {
    add("structure", "غرفة تخزين بباب وقفل", `${e.width}×${e.depth}×${e.height} م`, e.width * e.depth, "م²", BASE.storageM2Floor);
    add("structure", "باب غرفة التخزين", "باب خشبي مع قفل", 1, "قطعة", BASE.storageDoor);
    if (e.graphic) graphicM2 += (e.width + e.depth) * e.height;
  }
  for (const e of by("column")) add("structure", "عمود ديكوري", `${e.width}×${e.depth}×${e.height} م`, 1, "قطعة", BASE.column);

  const counters = by("counter");
  if (counters.length) add("furniture", "كاونتر استقبال مخصص", counters.map((c) => `${c.width}×${c.depth}×${c.height} م`).join(" + "), counters.length, "قطعة", BASE.counter);
  counters.forEach((c) => c.graphic && (graphicM2 += c.width * c.height));

  const screens = by("screen");
  for (const s of screens) {
    const inch = Math.round(Math.hypot(s.width, s.height) / 0.0254);
    add("av_equipment", `شاشة ${inch} بوصة (إيجار)`, `${inch}" 4K مع حامل جداري وكابلات، ${days} أيام`, days, "يوم", BASE.screenRentPerDayPerInch * inch, "rent");
  }

  for (const h of by("hanging_sign")) {
    const perim = h.shape === "cylinder" || h.shape === "ring" ? Math.PI * h.width : 2 * (h.width + h.depth);
    add("graphics", "يافطة معلقة (Hanging sign)", `${h.shape === "ring" ? "دائرية" : "مربعة"} ${h.width} م، ارتفاع ${h.height} م، قماش مطبوع على هيكل ألومنيوم`, perim * h.height, "م²", BASE.hangingSignM2);
    add("labor", "تعليق اليافطة (Rigging) من سقف القاعة", "خدمة المنظم + نقاط تعليق", 1, "خدمة", BASE.rigging, "service");
  }

  const shelves = by("shelf");
  if (shelves.length) add("furniture", "أرفف عرض منتجات", "أرفف MDF مدهونة مع إضاءة LED", shelves.length, "قطعة", BASE.shelf);
  const tables = by("table");
  if (tables.length) add("furniture", "طاولة اجتماعات (إيجار)", `${tables.length} طاولة، ${days} أيام`, tables.length * days, "طاولة/يوم", BASE.tableRentDay, "rent");
  const chairs = by("chair");
  if (chairs.length) add("furniture", "كراسي (إيجار)", `${chairs.length} كرسي، ${days} أيام`, chairs.length * days, "كرسي/يوم", BASE.chairRentDay, "rent");
  for (const l of by("lightbox")) {
    add("graphics", "لايت بوكس (Lightbox)", `${l.width}×${l.height} م، إطار ألومنيوم + قماش SEG + LED`, l.width * l.height, "م²", BASE.lightboxM2);
  }
  const plants = by("plant");
  if (plants.length) add("furniture", "نباتات ديكور (إيجار)", "نباتات صناعية/طبيعية بأصص", plants.length, "قطعة", BASE.plant, "rent");
  const spots = by("spotlight");
  if (spots.length) add("lighting", "سبوت لايت LED", "كشافات LED 30W على ذراع", spots.length, "قطعة", BASE.spotlight);
  for (const t of by("totem")) {
    add("structure", "توتم إعلاني", `${t.width}×${t.depth}×${t.height} م`, 1, "قطعة", BASE.totem);
    if (t.graphic) graphicM2 += 2 * (t.width + t.depth) * t.height;
  }
  const br = by("brochure_stand");
  if (br.length) add("furniture", "ستاند بروشورات", "أكريليك/معدن", br.length, "قطعة", BASE.brochure);

  if (graphicM2 > 0) add("graphics", "طباعة جرافيك كبيرة (Large format)", "طباعة UV/قماش مع تركيب", graphicM2, "م²", BASE.printM2);

  add("electrical", "توصيلات كهرباء وإضاءة عامة", "لوحة توزيع + كابلات + مخارج", area, "م²", BASE.electricalM2);
  add("labor", "تركيب وفك", "فريق نجارة وتركيب (قبل وبعد المعرض)", area, "م²", BASE.installM2, "service");
  add("logistics", "نقل وتخزين", "نقل من الورشة للمعرض والعودة", 1, "رحلة", BASE.logisticsFlat + BASE.logisticsM2 * area, "service");

  const production = items.reduce((s, i) => s + i.total, 0);
  items.push({
    category: "design",
    item: "تصميم ورسومات تنفيذية",
    specification: "تصميم 3D + رسومات تصنيع + ملفات طباعة",
    quantity: 1,
    unit: "مشروع",
    unitPrice: r2(production * BASE.designPercent),
    total: r2(production * BASE.designPercent),
    purchaseType: "service",
    source: "تقدير محلي",
  });

  return finalizeCost({
    currency,
    items,
    subtotal: 0,
    contingencyPercent: 10,
    taxPercent: reg.vat,
    total: 0,
    assumptions: [
      "الأسعار تقديرية لمتوسط السوق المحلي وقد تختلف حسب المورد والموسم.",
      "لا تشمل إيجار المساحة من منظم المعرض إلا لو ذُكر صراحة.",
      `أسعار الإيجار محسوبة لمدة ${days} أيام.`,
      `سعر الصرف المستخدم تقريبي (1 USD ≈ ${reg.fx} ${reg.currency}).`,
    ],
  });
}

/** يعيد حساب الإجماليات من البنود (لضمان تطابق أرقام الـ AI) */
/** رقم محدود: أي NaN/Infinity/سالب يتحول لقيمة آمنة */
const fin = (v: unknown, lo: number, hi: number, d = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

export function finalizeCost(cost: BoothSpec["cost"]): BoothSpec["cost"] {
  const items = cost.items.slice(0, 200).map((i) => {
    const quantity = r2(fin(i.quantity, 0, 1e5));
    const unitPrice = r2(fin(i.unitPrice, 0, 1e9));
    return { ...i, quantity, unitPrice, total: r2(quantity * unitPrice) };
  });
  const subtotal = r2(items.reduce((s, i) => s + i.total, 0));
  const contingencyPercent = fin(cost.contingencyPercent, 0, 100, 10);
  const taxPercent = fin(cost.taxPercent, 0, 100, 0);
  cost = { ...cost, contingencyPercent, taxPercent, assumptions: (cost.assumptions ?? []).slice(0, 30) };
  const withCont = subtotal * (1 + contingencyPercent / 100);
  const total = r2(withCont * (1 + taxPercent / 100));
  return { ...cost, items, subtotal, total };
}

export const CATEGORY_LABELS: Record<CostItem["category"], string> = {
  structure: "الهيكل والحوائط",
  flooring: "الأرضيات",
  graphics: "الجرافيك والطباعة",
  furniture: "الأثاث",
  av_equipment: "الشاشات والصوتيات",
  lighting: "الإضاءة",
  electrical: "الكهرباء",
  labor: "العمالة والتركيب",
  logistics: "النقل",
  design: "التصميم",
  space_rental: "إيجار المساحة",
  other: "أخرى",
};
