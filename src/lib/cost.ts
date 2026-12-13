import type { BoothElement, BoothInput, BoothSpec, CostItem } from "./schema";
import { tr, type Lang } from "./i18n";
import { rentalLabel, rentalOf } from "./rentals";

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
  "the uae": "uae",
  emirates: "uae",
  "abu dhabi": "uae",
  riyadh: "saudi arabia",
  jeddah: "saudi arabia",
  "saudi-arabia": "saudi arabia",
  doha: "qatar",
  cairo: "egypt",
  türkiye: "turkey",
  turkiye: "turkey",
  england: "uk",
  britain: "uk",
  "great britain": "uk",
  america: "usa",
  "united states of america": "usa",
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

/** سعر بالدولار → العملة المحلية بنفس معاملات محرك التكلفة */
export function usdToLocal(usd: number, input: Pick<BoothInput, "country" | "currency">): { value: number; currency: string } {
  const reg = regionFor(input.country);
  const currency = input.currency || reg.currency;
  const fx = currency === reg.currency ? reg.fx : currency === "USD" ? 1 : reg.fx;
  return { value: r2(usd * reg.factor * fx), currency };
}

/** يبني قائمة التكلفة (BOM) من عناصر البوث */
export function estimateCost(
  allElements: BoothElement[],
  input: Pick<BoothInput, "width" | "depth" | "country" | "eventDays" | "currency"> & { lang?: Lang },
): BoothSpec["cost"] {
  const L = (ar: string, en: string) => tr(input.lang, ar, en);
  const M2 = L("م²", "m²");
  const PCS = L("قطعة", "pc");
  const m = L("م", "m");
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
    items.push({ category, item, specification, quantity: q, unit, unitPrice, total: r2(q * unitPrice), purchaseType, source: L("تقدير محلي (متوسط سوق المعارض)", "Local estimate (exhibition market average)") });
  };

  // قطع كتالوج الإيجار: سعر يومي ثابت بدل التصنيع
  const rented = new Map<string, { label: string; usd: number; n: number }>();
  for (const e of allElements) {
    const r = rentalOf(e);
    if (!r) continue;
    const cur = rented.get(r.key) ?? { label: rentalLabel(r, input.lang ?? "ar"), usd: r.usdPerDay, n: 0 };
    cur.n++;
    rented.set(r.key, cur);
  }
  const elements = allElements.filter((e) => !rentalOf(e));
  for (const r of rented.values())
    add("furniture", L(`${r.label} (إيجار من الكتالوج)`, `${r.label} (catalogue rental)`), L(`${r.n} قطعة × ${days} أيام، شامل التوصيل والتركيب`, `${r.n} pc × ${days} days, delivery and setup included`), r.n * days, L("قطعة/يوم", "pc/day"), r.usd, "rent");

  const by = (t: BoothElement["type"]) => elements.filter((e) => e.type === t);

  for (const e of by("platform")) {
    const a = e.width * e.depth;
    if (e.height >= 0.05) add("flooring", L("أرضية مرفوعة (Platform)", "Raised platform floor"), L(`${e.width}×${e.depth} م، ارتفاع ${Math.round(e.height * 100)} سم، هيكل خشبي/معدني`, `${e.width}×${e.depth} m, ${Math.round(e.height * 100)} cm high, timber/steel frame`), a, M2, BASE.raisedFloorM2);
    const fl = e.material === "vinyl_floor" ? L("فينيل", "Vinyl") : e.material === "laminate_wood" ? L("باركيه HDF", "HDF laminate") : L("موكيت معارض", "Exhibition carpet");
    add("flooring", L(`تشطيب أرضية: ${fl}`, `Floor finish: ${fl}`), L(`${fl} مع تركيب`, `${fl}, supplied and installed`), a, M2, floorPrice(e.material));
  }

  let graphicM2 = 0;
  for (const e of by("wall")) {
    const a = e.width * e.height;
    const mat = e.material as keyof typeof BASE.wallM2;
    add("structure", L(`حائط: ${e.label}`, `Wall: ${e.label}`), L(`${e.width}×${e.height} م، سُمك ${Math.round(e.depth * 100)} سم، ${e.material}`, `${e.width}×${e.height} m, ${Math.round(e.depth * 100)} cm thick, ${e.material}`), a, M2, BASE.wallM2[mat] ?? BASE.wallM2.default);
    if (e.graphic) graphicM2 += a;
  }
  for (const e of by("header_fascia")) {
    add("structure", L("لوحة هيدر (Fascia)", "Header fascia"), L(`${e.width} م طول × ${e.height} م`, `${e.width} m long × ${e.height} m`), e.width, L("م طولي", "lin. m"), BASE.fasciaPerM);
    if (e.graphic) graphicM2 += e.width * e.height;
  }
  for (const e of by("storage_room")) {
    add("structure", L("غرفة تخزين بباب وقفل", "Lockable storage room"), `${e.width}×${e.depth}×${e.height} ${m}`, e.width * e.depth, M2, BASE.storageM2Floor);
    add("structure", L("باب غرفة التخزين", "Storage room door"), L("باب خشبي مع قفل", "Timber door with lock"), 1, PCS, BASE.storageDoor);
    if (e.graphic) graphicM2 += (e.width + e.depth) * e.height;
  }
  for (const e of by("column")) add("structure", L("عمود ديكوري", "Decorative column"), `${e.width}×${e.depth}×${e.height} ${m}`, 1, PCS, BASE.column);

  const counters = by("counter");
  if (counters.length) add("furniture", L("كاونتر استقبال مخصص", "Custom reception counter"), counters.map((c) => `${c.width}×${c.depth}×${c.height} ${m}`).join(" + "), counters.length, PCS, BASE.counter);
  counters.forEach((c) => c.graphic && (graphicM2 += c.width * c.height));

  const screens = by("screen");
  for (const s of screens) {
    const inch = Math.round(Math.hypot(s.width, s.height) / 0.0254);
    add("av_equipment", L(`شاشة ${inch} بوصة (إيجار)`, `${inch}" screen (rental)`), L(`${inch}" 4K مع حامل جداري وكابلات، ${days} أيام`, `${inch}" 4K with wall mount and cabling, ${days} days`), days, L("يوم", "day"), BASE.screenRentPerDayPerInch * inch, "rent");
  }

  for (const h of by("hanging_sign")) {
    const perim = h.shape === "cylinder" || h.shape === "ring" ? Math.PI * h.width : 2 * (h.width + h.depth);
    add("graphics", L("يافطة معلقة (Hanging sign)", "Hanging sign"), L(`${h.shape === "ring" ? "دائرية" : "مربعة"} ${h.width} م، ارتفاع ${h.height} م، قماش مطبوع على هيكل ألومنيوم`, `${h.shape === "ring" ? "Circular" : "Square"} ${h.width} m, ${h.height} m high, printed fabric on aluminium frame`), perim * h.height, M2, BASE.hangingSignM2);
    add("labor", L("تعليق اليافطة (Rigging) من سقف القاعة", "Sign rigging from the hall ceiling"), L("خدمة المنظم + نقاط تعليق", "Organiser service + rigging points"), 1, L("خدمة", "service"), BASE.rigging, "service");
  }

  const shelves = by("shelf");
  if (shelves.length) add("furniture", L("أرفف عرض منتجات", "Product display shelves"), L("أرفف MDF مدهونة مع إضاءة LED", "Painted MDF shelving with LED lighting"), shelves.length, PCS, BASE.shelf);
  const tables = by("table");
  if (tables.length) add("furniture", L("طاولة اجتماعات (إيجار)", "Meeting table (rental)"), L(`${tables.length} طاولة، ${days} أيام`, `${tables.length} table(s), ${days} days`), tables.length * days, L("طاولة/يوم", "table/day"), BASE.tableRentDay, "rent");
  const chairs = by("chair");
  if (chairs.length) add("furniture", L("كراسي (إيجار)", "Chairs (rental)"), L(`${chairs.length} كرسي، ${days} أيام`, `${chairs.length} chair(s), ${days} days`), chairs.length * days, L("كرسي/يوم", "chair/day"), BASE.chairRentDay, "rent");
  for (const l of by("lightbox")) {
    add("graphics", L("لايت بوكس (Lightbox)", "Lightbox"), L(`${l.width}×${l.height} م، إطار ألومنيوم + قماش SEG + LED`, `${l.width}×${l.height} m, aluminium frame + SEG fabric + LED`), l.width * l.height, M2, BASE.lightboxM2);
  }
  const plants = by("plant");
  if (plants.length) add("furniture", L("نباتات ديكور (إيجار)", "Decor plants (rental)"), L("نباتات صناعية/طبيعية بأصص", "Artificial/natural potted plants"), plants.length, PCS, BASE.plant, "rent");
  const spots = by("spotlight");
  if (spots.length) add("lighting", L("سبوت لايت LED", "LED spotlights"), L("كشافات LED 30W على ذراع", "30 W LED arm spotlights"), spots.length, PCS, BASE.spotlight);
  for (const t of by("totem")) {
    add("structure", L("توتم إعلاني", "Branded totem"), `${t.width}×${t.depth}×${t.height} ${m}`, 1, PCS, BASE.totem);
    if (t.graphic) graphicM2 += 2 * (t.width + t.depth) * t.height;
  }
  const br = by("brochure_stand");
  if (br.length) add("furniture", L("ستاند بروشورات", "Brochure stand"), L("أكريليك/معدن", "Acrylic/metal"), br.length, PCS, BASE.brochure);

  if (graphicM2 > 0) add("graphics", L("طباعة جرافيك كبيرة (Large format)", "Large-format graphics printing"), L("طباعة UV/قماش مع تركيب", "UV/fabric print, installed"), graphicM2, M2, BASE.printM2);

  add("electrical", L("توصيلات كهرباء وإضاءة عامة", "Electrical and general lighting"), L("لوحة توزيع + كابلات + مخارج", "Distribution board + cabling + outlets"), area, M2, BASE.electricalM2);
  add("labor", L("تركيب وفك", "Installation and dismantling"), L("فريق نجارة وتركيب (قبل وبعد المعرض)", "Carpentry and install crew (before and after the show)"), area, M2, BASE.installM2, "service");
  add("logistics", L("نقل وتخزين", "Transport and storage"), L("نقل من الورشة للمعرض والعودة", "Workshop-to-venue transport and return"), 1, L("رحلة", "trip"), BASE.logisticsFlat + BASE.logisticsM2 * area, "service");

  const production = items.reduce((s, i) => s + i.total, 0);
  items.push({
    category: "design",
    item: L("تصميم ورسومات تنفيذية", "Design and shop drawings"),
    specification: L("تصميم 3D + رسومات تصنيع + ملفات طباعة", "3D design + fabrication drawings + print files"),
    quantity: 1,
    unit: L("مشروع", "project"),
    unitPrice: r2(production * BASE.designPercent),
    total: r2(production * BASE.designPercent),
    purchaseType: "service",
    source: L("تقدير محلي", "Local estimate"),
  });

  return finalizeCost({
    currency,
    items,
    subtotal: 0,
    contingencyPercent: 10,
    taxPercent: reg.vat,
    total: 0,
    assumptions: [
      L("الأسعار تقديرية لمتوسط السوق المحلي وقد تختلف حسب المورد والموسم.", "Prices are estimates based on local market averages and may vary by supplier and season."),
      L("لا تشمل إيجار المساحة من منظم المعرض إلا لو ذُكر صراحة.", "Space rental from the organiser is not included unless stated."),
      L(`أسعار الإيجار محسوبة لمدة ${days} أيام.`, `Rental prices are calculated for ${days} days.`),
      L(`سعر الصرف المستخدم تقريبي (1 USD ≈ ${reg.fx} ${reg.currency}).`, `Approximate exchange rate used (1 USD ≈ ${reg.fx} ${reg.currency}).`),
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

export const CATEGORY_LABELS_EN: Record<CostItem["category"], string> = {
  structure: "Structure & walls",
  flooring: "Flooring",
  graphics: "Graphics & print",
  furniture: "Furniture",
  av_equipment: "Screens & AV",
  lighting: "Lighting",
  electrical: "Electrical",
  labor: "Labour & installation",
  logistics: "Logistics",
  design: "Design",
  space_rental: "Space rental",
  other: "Other",
};

/** أسماء فئات التكلفة باللغة المطلوبة */
export const categoryLabels = (lang: Lang = "ar") => (lang === "en" ? CATEGORY_LABELS_EN : CATEGORY_LABELS);
