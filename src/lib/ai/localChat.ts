import { FEATURES, type BoothInput } from "../schema";
import { applyPatch, type BriefPatch } from "./chatPrompt";
import type { ChatTurn } from "./chatTypes";

/**
 * مساعد محلي بدون AI: يفهم المقاسات والألوان والنوع والمكونات من النص
 * بقواعد بسيطة، عشان الشات يشتغل حتى من غير مفتاح API.
 */

const COLOR_WORDS: [RegExp, string][] = [
  [/أحمر|احمر|red/i, "#d62828"],
  [/أزرق|ازرق|كحلي|blue|navy/i, "#1d4ed8"],
  [/أخضر|اخضر|green/i, "#16a34a"],
  [/أسود|اسود|black/i, "#111111"],
  [/أبيض|ابيض|white/i, "#ffffff"],
  [/ذهبي|دهبي|gold/i, "#c9a227"],
  [/برتقالي|orange/i, "#f97316"],
  [/بنفسجي|موف|purple/i, "#7c3aed"],
  [/رمادي|رصاصي|gr[ae]y/i, "#6b7280"],
  [/فضي|silver/i, "#c0c4ca"],
  [/وردي|بينك|pink/i, "#ec4899"],
  [/أصفر|اصفر|yellow/i, "#facc15"],
  [/تركواز|سماوي|teal|cyan/i, "#0891b2"],
  [/بيج|beige/i, "#e7dcc8"],
];

const FEATURE_WORDS: [RegExp, (typeof FEATURES)[number]][] = [
  [/كاونتر|استقبال|counter|reception/i, "reception_counter"],
  [/شاش|screen|tv/i, "screens"],
  [/مخزن|تخزين|storage/i, "storage_room"],
  [/اجتماع|meeting|طاول/i, "meeting_area"],
  [/رف|أرفف|shel/i, "product_shelves"],
  [/معلق|hanging/i, "hanging_sign"],
  [/لايت ?بوكس|lightbox/i, "lightbox"],
  [/أرضية مرفوعة|ارضية مرفوعة|platform|raised/i, "raised_floor"],
  [/نبات|زرع|plant/i, "plants"],
  [/بروشور|brochure/i, "brochure_stand"],
  [/توتم|totem/i, "totem"],
  [/سبوت|إضاءة|اضاءة|spot/i, "spotlights"],
];

const COUNTRIES: [RegExp, string][] = [
  [/مصر|egypt|القاهرة|cairo|الإسكندرية/i, "Egypt"],
  [/السعودية|saudi|الرياض|riyadh|جدة|jeddah/i, "Saudi Arabia"],
  [/الإمارات|الامارات|uae|دبي|dubai|أبوظبي|abu dhabi/i, "UAE"],
  [/قطر|qatar|الدوحة|doha/i, "Qatar"],
  [/الكويت|kuwait/i, "Kuwait"],
  [/الأردن|الاردن|jordan|عمّان|amman/i, "Jordan"],
  [/المغرب|morocco|الدار البيضاء|casablanca/i, "Morocco"],
  [/تركيا|turkey|إسطنبول|istanbul/i, "Turkey"],
  [/ألمانيا|المانيا|germany|berlin|frankfurt/i, "Germany"],
  [/أمريكا|usa|las vegas|new york/i, "USA"],
];
const CITIES = ["القاهرة", "الإسكندرية", "الرياض", "جدة", "الدمام", "دبي", "أبوظبي", "الدوحة", "الكويت", "عمّان", "الدار البيضاء", "إسطنبول"];

const num = (s: string) => parseFloat(s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(",", "."));

export function localChat(turns: ChatTurn[], brief: BoothInput): { reply: string; patch: BriefPatch; model: string } {
  const last = [...turns].reverse().find((t) => t.role === "user");
  const text = (last?.text || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const patch: BriefPatch = {};
  const understood: string[] = [];

  const dims = text.match(/(\d+(?:[.,]\d+)?)\s*(?:م|متر|m)?\s*(?:x|×|\*|في|ف)\s*(\d+(?:[.,]\d+)?)/i);
  if (dims) {
    const a = num(dims[1]),
      b = num(dims[2]);
    patch.width = Math.max(a, b);
    patch.depth = Math.min(a, b);
    understood.push(`المقاس ${patch.width}×${patch.depth} م`);
  }
  const h = text.match(/(?:ارتفاع|الارتفاع|height)\s*(\d+(?:[.,]\d+)?)/i);
  if (h) {
    patch.height = num(h[1]);
    understood.push(`الارتفاع ${patch.height} م`);
  }

  // الألوان بترتيب ظهورها في الكلام
  const found: { at: number; c: string }[] = [...text.matchAll(/#[0-9a-f]{6}\b/gi)].map((m) => ({ at: m.index ?? 0, c: m[0] }));
  for (const [re, c] of COLOR_WORDS) {
    const m = text.match(re);
    if (m) found.push({ at: m.index ?? 0, c });
  }
  const colors = found.sort((x, y) => x.at - y.at).map((f) => f.c).slice(0, 3);
  if (colors.length) {
    patch.colors = { primary: colors[0], ...(colors[1] ? { secondary: colors[1] } : {}), ...(colors[2] ? { accent: colors[2] } : {}) };
    understood.push(`الألوان ${colors.join("، ")}`);
  }

  if (/شبه جزيرة|peninsula/i.test(text)) patch.boothType = "peninsula";
  else if (/جزيرة|island|4 جهات|اربع جهات/i.test(text)) patch.boothType = "island";
  else if (/ركني|ركنة|corner|جهتين/i.test(text)) patch.boothType = "corner";
  else if (/داخلي|inline|جهة واحدة/i.test(text)) patch.boothType = "inline";
  if (patch.boothType) understood.push(`نوع البوث ${patch.boothType}`);

  const styles: [RegExp, BoothInput["style"]][] = [
    [/فاخر|luxury|فخم/i, "luxury"],
    [/بسيط|minimal/i, "minimal"],
    [/تقني|تكنولوج|tech/i, "tech"],
    [/طبيعي|natural|خشب/i, "natural"],
    [/صناعي|industrial/i, "industrial"],
    [/عصري|حديث|modern/i, "modern"],
  ];
  const st = styles.find(([re]) => re.test(text));
  if (st) {
    patch.style = st[1];
    understood.push(`الأسلوب ${st[1]}`);
  }
  // مستوى التكلفة
  if (/اقتصاد|توفير|أقل تكلفة|ارخص|أرخص|budget|economy/i.test(text)) {
    patch.tier = "economy";
    understood.push("مستوى اقتصادي");
  } else if (/بريميوم|premium|أعلى مستوى|فخم جدا|فاخر جدا|vip/i.test(text)) {
    patch.tier = "premium";
    understood.push("مستوى فاخر");
  }

  const feats = FEATURE_WORDS.filter(([re]) => re.test(text)).map(([, f]) => f);
  if (feats.length) {
    patch.features = [...new Set([...brief.features, ...feats])];
    understood.push(`المكونات: ${feats.length}`);
  }
  const scr = text.match(/(\d+)\s*(?:شاش|screens?)/i);
  if (scr) patch.screensCount = Math.min(8, parseInt(scr[1]));
  const days = text.match(/(\d+)\s*(?:أيام|ايام|يوم|days?)/i);
  if (days) patch.eventDays = Math.min(30, parseInt(days[1]));
  const budget = text.match(/(?:ميزانية|الميزانية|budget)\D{0,10}(\d[\d,\.]*)\s*(k|ألف|الف|مليون)?/i);
  if (budget) {
    let v = num(budget[1].replace(/,/g, ""));
    if (budget[2] && /k|ألف|الف/i.test(budget[2])) v *= 1000;
    if (budget[2] && /مليون/.test(budget[2])) v *= 1_000_000;
    patch.budget = v;
    understood.push(`الميزانية ${v.toLocaleString("ar-EG")}`);
  }
  const country = COUNTRIES.find(([re]) => re.test(text));
  if (country) {
    patch.country = country[1];
    const city = CITIES.find((c) => text.includes(c));
    if (city) patch.city = city;
    understood.push(`الموقع ${city ? city + "، " : ""}${country[1]}`);
  }
  const name = text.match(/(?:اسم الشركة|شركة|company)\s*[:：]?\s*["«]?([\p{L}\p{N}&\- ]{2,40}?)["»]?(?=[،,.\n]|\s+(?:و|في|بتاعت|عايز|عاوز|محتاج)|$)/iu);
  if (name && name[1].trim().length > 1) {
    patch.companyName = name[1].trim();
    understood.push(`اسم الشركة ${patch.companyName}`);
  }
  const ev = text.match(/(?:معرض|إيفنت|ايفنت|event|expo)\s+([\p{L}\p{N} ]{2,40}?)(?=[،,.\n]|$)/iu);
  if (ev) patch.eventName = ev[1].trim();

  const res = applyPatch(brief, patch);
  const missing: string[] = [];
  const b = res.brief;
  if (!patch.companyName && b.companyName === "Nova Tech") missing.push("اسم الشركة");
  if (!dims) missing.push("المقاس (مثلاً 6×4 متر)");
  if (!patch.country) missing.push("الدولة والمدينة");

  const reply = understood.length
    ? `تمام، حدّثت: ${understood.join("، ")}.${missing.length ? `\nمحتاج كمان: ${missing.slice(0, 2).join(" و")}.` : "\nالبيانات كفاية، تقدر تدوس «ابني البوث»."}\n\n(المساعد المحلي شغّال؛ ضيف مفتاح API من الإعدادات لفهم أدق.)`
    : `مفهمتش تفاصيل محددة من الرسالة. جرّب تكتب مثلاً: «شركة نوفا، بوث ركني 6×4 ارتفاع 4، ألوان أزرق وأبيض، فيه كاونتر و2 شاشة، في القاهرة».\n\n(لفهم أذكى للكلام والصور ضيف مفتاح API من ⚙ الإعدادات.)`;

  return { reply, patch: res.error ? {} : patch, model: "local" };
}
