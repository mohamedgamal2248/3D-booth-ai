import { FEATURES, type BoothInput } from "../schema";
import { applyPatch, type BriefPatch } from "./chatPrompt";
import type { ChatTurn } from "./chatTypes";
import { localeOf, tr, type Lang } from "../i18n";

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
  [/اجتماع|meeting|طاول|\btables?\b|seating/i, "meeting_area"],
  [/رف|أرفف|shel|display units?/i, "product_shelves"],
  [/معلق|hanging|suspended/i, "hanging_sign"],
  [/لايت ?بوكس|lightbox/i, "lightbox"],
  [/أرضية مرفوعة|ارضية مرفوعة|platform|raised/i, "raised_floor"],
  [/نبات|زرع|plant/i, "plants"],
  [/بروشور|brochure/i, "brochure_stand"],
  [/توتم|totem/i, "totem"],
  [/سبوت|إضاءة|اضاءة|spot|lighting/i, "spotlights"],
];

const COUNTRIES: [RegExp, string][] = [
  [/مصر|egypt|القاهرة|cairo|الإسكندرية/i, "Egypt"],
  [/السعودية|saudi|\bksa\b|الرياض|riyadh|جدة|jeddah|dammam/i, "Saudi Arabia"],
  [/الإمارات|الامارات|\buae\b|emirates|دبي|dubai|أبوظبي|abu dhabi|sharjah/i, "UAE"],
  [/قطر|qatar|الدوحة|doha/i, "Qatar"],
  [/الكويت|kuwait/i, "Kuwait"],
  [/الأردن|الاردن|jordan|عمّان|amman/i, "Jordan"],
  [/المغرب|morocco|الدار البيضاء|casablanca/i, "Morocco"],
  [/تركيا|turkey|إسطنبول|istanbul/i, "Turkey"],
  [/ألمانيا|المانيا|germany|berlin|frankfurt/i, "Germany"],
  [/أمريكا|\busa\b|united states|america|las vegas|new york|chicago|orlando/i, "USA"],
  [/بريطانيا|\buk\b|united kingdom|england|london|birmingham/i, "UK"],
  [/البحرين|bahrain|manama/i, "Bahrain"],
  [/عُمان|سلطنة عمان|\boman\b|muscat/i, "Oman"],
  [/فرنسا|france|paris/i, "France"],
  [/إسبانيا|spain|barcelona|madrid/i, "Spain"],
  [/إيطاليا|italy|milan|rome/i, "Italy"],
];
const CITIES = ["القاهرة", "الإسكندرية", "الرياض", "جدة", "الدمام", "دبي", "أبوظبي", "الدوحة", "الكويت", "عمّان", "الدار البيضاء", "إسطنبول"];
const CITIES_EN = ["Cairo", "Alexandria", "Riyadh", "Jeddah", "Dammam", "Dubai", "Abu Dhabi", "Sharjah", "Doha", "Kuwait City", "Amman", "Casablanca", "Istanbul", "Berlin", "Frankfurt", "Las Vegas", "New York", "London", "Paris", "Barcelona", "Madrid", "Milan", "Manama", "Muscat"];

const num = (s: string) => parseFloat(s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(",", "."));

export function localChat(turns: ChatTurn[], brief: BoothInput, lang: Lang = "ar"): { reply: string; patch: BriefPatch; model: string } {
  const L = (ar: string, en: string) => tr(lang, ar, en);
  const sep = L("، ", ", ");
  const last = [...turns].reverse().find((t) => t.role === "user");
  const text = (last?.text || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const patch: BriefPatch = {};
  const understood: string[] = [];

  const dims = text.match(/(\d+(?:[.,]\d+)?)\s*(?:م|متر|m|meters?|metres?)?\s*(?:x|×|\*|في|ف|by)\s*(\d+(?:[.,]\d+)?)/i);
  if (dims) {
    const a = num(dims[1]),
      b = num(dims[2]);
    patch.width = Math.max(a, b);
    patch.depth = Math.min(a, b);
    understood.push(L(`المقاس ${patch.width}×${patch.depth} م`, `size ${patch.width}×${patch.depth} m`));
  }
  const h = text.match(/(?:ارتفاع|الارتفاع|height)\s*(?:of|is|:)?\s*(\d+(?:[.,]\d+)?)/i) ?? text.match(/(\d+(?:[.,]\d+)?)\s*(?:m|meters?|metres?)\s+(?:high|tall)/i);
  if (h) {
    patch.height = num(h[1]);
    understood.push(L(`الارتفاع ${patch.height} م`, `height ${patch.height} m`));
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
    understood.push(L(`الألوان ${colors.join("، ")}`, `colours ${colors.join(", ")}`));
  }

  if (/شبه جزيرة|peninsula/i.test(text)) patch.boothType = "peninsula";
  else if (/جزيرة|island|4 جهات|اربع جهات/i.test(text)) patch.boothType = "island";
  else if (/ركني|ركنة|corner|جهتين/i.test(text)) patch.boothType = "corner";
  else if (/داخلي|inline|جهة واحدة/i.test(text)) patch.boothType = "inline";
  if (patch.boothType) {
    const TYPE_AR = { inline: "داخلي", corner: "ركني", peninsula: "شبه جزيرة", island: "جزيرة" } as const;
    understood.push(L(`نوع البوث ${TYPE_AR[patch.boothType]}`, `${patch.boothType} booth`));
  }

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
    understood.push(L(`الأسلوب ${st[1]}`, `${st[1]} style`));
  }
  // مستوى التكلفة
  if (/اقتصاد|توفير|أقل تكلفة|ارخص|أرخص|economy|cheap|low[- ]cost|affordable|budget[- ]friendly/i.test(text)) {
    patch.tier = "economy";
    understood.push(L("مستوى اقتصادي", "economy tier"));
  } else if (/بريميوم|premium|أعلى مستوى|فخم جدا|فاخر جدا|vip/i.test(text)) {
    patch.tier = "premium";
    understood.push(L("مستوى فاخر", "premium tier"));
  }

  const feats = FEATURE_WORDS.filter(([re]) => re.test(text)).map(([, f]) => f);
  if (feats.length) {
    patch.features = [...new Set([...brief.features, ...feats])];
    understood.push(L(`المكونات: ${feats.length}`, `${feats.length} ${feats.length === 1 ? "feature" : "features"}`));
  }
  const scr = text.match(/(\d+)\s*(?:شاش|screens?)/i);
  if (scr) patch.screensCount = Math.min(8, parseInt(scr[1]));
  const days = text.match(/(\d+)\s*(?:أيام|ايام|يوم|days?)/i);
  if (days) patch.eventDays = Math.min(30, parseInt(days[1]));
  const budget = text.match(/(?:ميزانية|الميزانية|budget)\D{0,10}(\d[\d,\.]*)\s*(k|ألف|الف|مليون|thousand|million|m\b)?/i);
  if (budget) {
    let v = num(budget[1].replace(/,/g, ""));
    if (budget[2] && /^(k|ألف|الف|thousand)$/i.test(budget[2])) v *= 1000;
    if (budget[2] && /^(مليون|million|m)$/i.test(budget[2])) v *= 1_000_000;
    patch.budget = v;
    understood.push(L(`الميزانية ${v.toLocaleString(localeOf(lang))}`, `budget ${v.toLocaleString(localeOf(lang))}`));
  }
  const country = COUNTRIES.find(([re]) => re.test(text));
  if (country) {
    patch.country = country[1];
    const city = CITIES.find((c) => text.includes(c)) ?? CITIES_EN.find((c) => new RegExp(`\\b${c}\\b`, "i").test(text));
    if (city) patch.city = city;
    understood.push(L(`الموقع ${city ? city + "، " : ""}${country[1]}`, `location ${city ? city + ", " : ""}${country[1]}`));
  }
  const name = text.match(/(?:اسم الشركة|شركة|company(?:\s+(?:name|called|named))?|called|named)\s*(?:is\s+)?[:：]?\s*["«“]?([\p{L}\p{N}&\- ]{2,40}?)["»”]?(?=[،,.\n]|\s+(?:و|في|بتاعت|عايز|عاوز|محتاج|and|in|at|with|wants?|needs?|for|is)\b|$)/iu);
  if (name && name[1].trim().length > 1) {
    patch.companyName = name[1].trim();
    understood.push(L(`اسم الشركة ${patch.companyName}`, `company name ${patch.companyName}`));
  }
  const ev = text.match(/(?:معرض|إيفنت|ايفنت|event|expo|exhibition|show)\s+([\p{L}\p{N} ]{2,40}?)(?=[،,.\n]|$)/iu);
  if (ev) patch.eventName = ev[1].trim();

  const res = applyPatch(brief, patch);
  const missing: string[] = [];
  const b = res.brief;
  if (!patch.companyName && b.companyName === "Nova Tech") missing.push(L("اسم الشركة", "the company name"));
  if (!dims) missing.push(L("المقاس (مثلاً 6×4 متر)", "the size (e.g. 6×4 m)"));
  if (!patch.country) missing.push(L("الدولة والمدينة", "the country and city"));

  const reply = understood.length
    ? L(
        `تمام، حدّثت: ${understood.join(sep)}.${missing.length ? `\nمحتاج كمان: ${missing.slice(0, 2).join(" و")}.` : "\nالبيانات كفاية، تقدر تدوس «ابني البوث»."}\n\n(المساعد المحلي شغّال؛ ضيف مفتاح API من الإعدادات لفهم أدق.)`,
        `Got it, I updated: ${understood.join(sep)}.${missing.length ? `\nI still need ${missing.slice(0, 2).join(" and ")}.` : "\nThat's enough to start — press “Build booth”."}\n\n(The local assistant is active; add an API key in Settings for smarter understanding.)`,
      )
    : L(
        `مفهمتش تفاصيل محددة من الرسالة. جرّب تكتب مثلاً: «شركة نوفا، بوث ركني 6×4 ارتفاع 4، ألوان أزرق وأبيض، فيه كاونتر و2 شاشة، في القاهرة».\n\n(لفهم أذكى للكلام والصور ضيف مفتاح API من ⚙ الإعدادات.)`,
        `I couldn't pick out specific details. Try something like: “Company Nova, corner booth 6x4, height 4, blue and white, with a counter and 2 screens, in Dubai”.\n\n(For smarter understanding of text and images, add an API key in ⚙ Settings.)`,
      );

  return { reply, patch: res.error ? {} : patch, model: "local" };
}
