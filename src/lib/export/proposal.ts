import { CATEGORY_LABELS } from "../cost";
import type { BoothInput, BoothSpec, CostItem, GenerationResult } from "../schema";
import { tierInfo } from "../variants";
import { isSafeImageDataUrl } from "../safeImage";
import { floorPlanSvg } from "./drawings";
import { ELEVATION_SIDES, elevationSvg } from "./elevations";

/* ------------------------------------------------------------------ */
/*  ملف عرض للعميل (Proposal) — صفحات A4 جاهزة للطباعة كـ PDF          */
/* ------------------------------------------------------------------ */

export type ProposalLang = "ar" | "en";

const T = {
  ar: {
    proposal: "عرض تصميم بوث",
    prepared: "أُعدّ بتاريخ",
    size: "المقاس",
    area: "المساحة",
    height: "أقصى ارتفاع",
    type: "نوع البوث",
    tier: "المستوى",
    total: "التكلفة التقديرية",
    days: "مدة التنفيذ",
    dayUnit: "يوم",
    concept: "الفكرة التصميمية",
    palette: "ألوان الهوية",
    materials: "الخامات الرئيسية",
    views: "المناظير",
    plan: "المخطط الأرضي",
    elevations: "الواجهات",
    cost: "ملخص التكلفة التقديرية",
    category: "الفئة",
    amount: "القيمة",
    share: "النسبة",
    subtotal: "الإجمالي الفرعي",
    contingency: "احتياطي",
    tax: "ضريبة",
    grand: "الإجمالي التقديري",
    budget: "الميزانية",
    within: "داخل الميزانية",
    over: "أعلى من الميزانية",
    assumptions: "الافتراضات",
    timeline: "الجدول الزمني",
    notes: "ملاحظات التنفيذ",
    next: "الخطوات التالية",
    nextSteps: [
      "مراجعة التصميم والموافقة عليه أو طلب التعديلات",
      "مطابقة المقاسات مع مخطط المعرض الرسمي واشتراطات المنظّم",
      "اعتماد ملفات الطباعة النهائية واللوجو بجودة عالية",
      "طلب عروض أسعار نهائية من المنفذين بناءً على حزمة الملفات المرفقة",
    ],
    phases: ["اعتماد التصميم", "التصنيع والنجارة", "الطباعة والجرافيك", "النقل والتركيب"],
    disclaimer: "الأسعار تقديرية وقابلة للتغيير حسب عروض المنفذين وأسعار السوق وقت التنفيذ.",
    m: "م",
    m2: "م²",
    print: "طباعة / حفظ PDF",
    sm: "م",
    types: { inline: "داخلي (جهة واحدة)", corner: "ركني (جهتين)", peninsula: "شبه جزيرة (3 جهات)", island: "جزيرة (4 جهات)" },
    elementsCount: "عدد العناصر",
    by: "صُمّم بواسطة Booth AI",
  },
  en: {
    proposal: "Booth Design Proposal",
    prepared: "Prepared on",
    size: "Size",
    area: "Area",
    height: "Max height",
    type: "Booth type",
    tier: "Tier",
    total: "Estimated cost",
    days: "Lead time",
    dayUnit: "days",
    concept: "Design concept",
    palette: "Brand palette",
    materials: "Key materials",
    views: "Perspectives",
    plan: "Floor plan",
    elevations: "Elevations",
    cost: "Estimated cost summary",
    category: "Category",
    amount: "Amount",
    share: "Share",
    subtotal: "Subtotal",
    contingency: "Contingency",
    tax: "Tax",
    grand: "Estimated total",
    budget: "Budget",
    within: "Within budget",
    over: "Over budget",
    assumptions: "Assumptions",
    timeline: "Timeline",
    notes: "Build notes",
    next: "Next steps",
    nextSteps: [
      "Review the design and approve or request changes",
      "Check dimensions against the official venue floor plan and organiser rules",
      "Approve final print artwork and high-resolution logo",
      "Request final quotes from builders using the attached file package",
    ],
    phases: ["Design approval", "Fabrication & joinery", "Print & graphics", "Logistics & install"],
    disclaimer: "Prices are estimates and may change with builder quotes and market prices at the time of production.",
    m: "m",
    m2: "m²",
    print: "Print / Save as PDF",
    sm: "m",
    types: { inline: "Inline (1 side open)", corner: "Corner (2 sides)", peninsula: "Peninsula (3 sides)", island: "Island (4 sides)" },
    elementsCount: "Elements",
    by: "Designed with Booth AI",
  },
} as const;

const CATEGORY_EN: Record<CostItem["category"], string> = {
  structure: "Structure & walls",
  flooring: "Flooring",
  graphics: "Graphics & print",
  furniture: "Furniture",
  av_equipment: "AV equipment",
  lighting: "Lighting",
  electrical: "Electrical",
  labor: "Labour & install",
  logistics: "Logistics",
  design: "Design",
  space_rental: "Space rental",
  other: "Other",
};

const MATERIAL_NAMES: Record<string, { ar: string; en: string }> = {
  mdf_painted: { ar: "MDF مدهون", en: "Painted MDF" },
  wood_veneer: { ar: "قشرة خشب طبيعي", en: "Wood veneer" },
  aluminum: { ar: "ألومنيوم", en: "Aluminium" },
  glass: { ar: "زجاج", en: "Glass" },
  acrylic: { ar: "أكريليك", en: "Acrylic" },
  fabric_tension: { ar: "قماش مشدود (SEG)", en: "Tension fabric (SEG)" },
  carpet: { ar: "موكيت معارض", en: "Exhibition carpet" },
  vinyl_floor: { ar: "أرضية فينيل", en: "Vinyl floor" },
  laminate_wood: { ar: "باركيه HDF", en: "Laminate wood floor" },
  steel: { ar: "حديد", en: "Steel" },
  pvc_print: { ar: "طباعة PVC", en: "PVC print" },
  foliage: { ar: "نباتات", en: "Foliage" },
  led: { ar: "إضاءة LED", en: "LED" },
};

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const inlineSvg = (svg: string) => svg.replace(/<\?xml[^>]*\?>\s*/, "").replace(/<svg ([^>]*?)width="[\d.]+" height="[\d.]+"/, '<svg $1width="100%" preserveAspectRatio="xMidYMid meet"');

function money(n: number, currency: string, lang: ProposalLang) {
  try {
    return new Intl.NumberFormat(lang === "ar" ? "ar-EG" : "en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${Math.round(n).toLocaleString(lang === "ar" ? "ar-EG" : "en-US")} ${esc(currency)}`;
  }
}

export interface ProposalOptions {
  spec: BoothSpec;
  input: BoothInput;
  result: Pick<GenerationResult, "source" | "model">;
  images: { name: string; dataUrl: string }[];
  logo?: string | null;
  lang?: ProposalLang;
  autoPrint?: boolean;
}

export function proposalHtml(o: ProposalOptions): string {
  const lang = o.lang ?? "ar";
  const t = T[lang];
  const { spec, input } = o;
  const c = spec.cost;
  const P = spec.palette;
  const area = Math.round(spec.footprint.width * spec.footprint.depth * 100) / 100;
  const date = new Date().toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { year: "numeric", month: "long", day: "numeric" });
  const img = (name: string) => o.images.find((i) => i.name.includes(name))?.dataUrl;
  // الصورة الواقعية (لو اتعملت) هي الغلاف، وإلا منظور الـ 3D
  const hero = img("render-1") ?? img("iso") ?? o.images[0]?.dataUrl;
  const tier = input.tier ?? "balanced";
  const tierLabel = tierInfo(lang)[tier].label;

  // الفئات
  const byCat = new Map<CostItem["category"], number>();
  c.items.forEach((i) => byCat.set(i.category, (byCat.get(i.category) ?? 0) + i.total));
  const cats = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
  const maxCat = Math.max(1, ...cats.map(([, v]) => v));
  const catRows = cats
    .map(
      ([k, v]) =>
        `<tr><td>${esc(lang === "ar" ? CATEGORY_LABELS[k] : CATEGORY_EN[k])}</td><td class="bar-cell"><span style="width:${((v / maxCat) * 100).toFixed(1)}%"></span></td><td class="num">${money(v, c.currency, lang)}</td><td class="num">${c.subtotal ? ((v / c.subtotal) * 100).toFixed(0) : 0}%</td></tr>`,
    )
    .join("");

  // الخامات المستخدمة
  const mats = new Map<string, number>();
  spec.elements.forEach((e) => mats.set(e.material, (mats.get(e.material) ?? 0) + 1));
  const materials = [...mats.keys()].slice(0, 8).map((m) => `<li>${esc(MATERIAL_NAMES[m]?.[lang] ?? m)}</li>`).join("");

  // الجدول الزمني (نسب تقريبية من مدة التنفيذ)
  const days = Math.max(4, spec.timelineDays);
  const split = [0.15, 0.45, 0.2, 0.2];
  let acc = 0;
  const phases = t.phases
    .map((name, i) => {
      const d = Math.max(1, Math.round(days * split[i]));
      const start = acc;
      acc += d;
      return { name, d, start };
    })
    .map(
      (p) =>
        `<div class="phase"><div class="phase-name">${esc(p.name)}</div><div class="phase-track"><span style="margin-inline-start:${((p.start / acc) * 100).toFixed(1)}%;width:${((p.d / acc) * 100).toFixed(1)}%"></span></div><div class="phase-d">${p.d} ${t.dayUnit}</div></div>`,
    )
    .join("");

  const views = (img("render-1") ? ["render-2", "iso", "iso2", "front"] : ["iso2", "front", "top"]).map((n) => img(n)).filter(Boolean).slice(0, 3) as string[];
  const elev = ELEVATION_SIDES.map((s) => `<figure class="elev">${inlineSvg(elevationSvg(spec, s, { lang, compact: true }))}</figure>`).join("");
  const budgetLine = input.budget
    ? `<div class="budget ${c.total <= input.budget ? "ok" : "over"}">${t.budget}: ${money(input.budget, c.currency, lang)} — ${c.total <= input.budget ? t.within : t.over}</div>`
    : "";
  const footer = (n: number) => `<footer><span>${esc(input.companyName)} · ${esc(spec.title)}</span><span>${n}</span></footer>`;

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${lang === "ar" ? "rtl" : "ltr"}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(input.companyName)} — ${t.proposal}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
@page{size:A4;margin:0}
*{box-sizing:border-box}
html,body{margin:0;background:#e9e9e9;color:#0a0a0a;font-family:"IBM Plex Sans Arabic",Tahoma,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{width:210mm;height:297mm;margin:12px auto;background:#fff;position:relative;padding:18mm 16mm 20mm;overflow:hidden;page-break-after:always;break-after:page;box-shadow:0 2px 12px rgba(0,0,0,.08)}
.page:last-child{page-break-after:auto;break-after:auto}
h1{font-size:34pt;line-height:1.1;margin:0;letter-spacing:-.02em}
h2{font-size:17pt;margin:0 0 6mm;padding-bottom:3mm;border-bottom:2px solid #0a0a0a}
h3{font-size:11pt;margin:6mm 0 2mm;color:#555;font-weight:600}
p{font-size:10.5pt;line-height:1.85;margin:0 0 3mm}
.muted{color:#777}
.cover{padding:0;display:flex;flex-direction:column}
.cover-top{background:#0a0a0a;color:#fff;padding:16mm 16mm 12mm}
.cover-top .eyebrow{font-size:10pt;letter-spacing:.12em;text-transform:uppercase;opacity:.7;margin-bottom:6mm}
.cover-top .logo{max-height:18mm;max-width:60mm;margin-bottom:6mm;background:#fff;padding:2mm;border-radius:2mm}
.cover-top .sub{font-size:12pt;opacity:.8;margin-top:3mm}
.hero{flex:1;background:#f3f3f3;display:flex;align-items:center;justify-content:center;overflow:hidden}
.hero img{width:100%;height:100%;object-fit:cover}
.facts{display:grid;grid-template-columns:repeat(4,1fr);border-top:1px solid #e5e5e5}
.facts div{padding:5mm 6mm;border-inline-start:1px solid #e5e5e5}
.facts div:first-child{border-inline-start:0}
.facts span{display:block;font-size:8.5pt;color:#777}
.facts b{font-size:13pt}
.cover-foot{display:flex;justify-content:space-between;padding:4mm 16mm 6mm;font-size:9pt;color:#777}
.two{display:grid;grid-template-columns:1fr 1fr;gap:5mm}
.views img{width:100%;border-radius:2mm;border:1px solid #e5e5e5;display:block}
.views .wide{grid-column:span 2}
.swatches{display:flex;gap:3mm;margin:2mm 0}
.swatches div{flex:1}
.swatches i{display:block;height:13mm;border-radius:2mm;border:1px solid rgba(0,0,0,.12)}
.swatches small{font-size:8pt;color:#777;direction:ltr;display:block;margin-top:1mm}
ul{margin:0;padding-inline-start:5mm;font-size:10pt;line-height:1.8}
.plan svg{width:100%;height:auto;max-height:175mm;display:block}
.elevs{display:grid;grid-template-columns:1fr 1fr;gap:4mm}
.elev{margin:0;border:1px solid #e5e5e5;border-radius:2mm;padding:2mm;background:#fff}
.elev svg{width:100%;height:auto;display:block;max-height:105mm}
table{width:100%;border-collapse:collapse;font-size:9.5pt}
td,th{padding:2.2mm 1.5mm;border-bottom:1px solid #eee;text-align:start}
th{font-weight:500;color:#777;font-size:8.5pt}
.num{text-align:end;white-space:nowrap;font-variant-numeric:tabular-nums}
.bar-cell{width:38%}
.bar-cell span{display:block;height:2.2mm;background:#0a0a0a;border-radius:2mm}
.totals{margin-top:5mm;border-top:2px solid #0a0a0a;padding-top:3mm}
.totals div{display:flex;justify-content:space-between;font-size:10pt;padding:1mm 0}
.grand{font-size:22pt;font-weight:700;margin-top:2mm}
.budget{margin-top:3mm;padding:2.5mm 4mm;border-radius:2mm;font-size:10pt;border:1px solid #0a0a0a}
.budget.over{border-color:#b42318;color:#b42318}
.phase{display:grid;grid-template-columns:42mm 1fr 18mm;align-items:center;gap:3mm;margin-bottom:3mm;font-size:10pt}
.phase-track{height:5mm;background:#f1f1f1;border-radius:3mm;overflow:hidden;display:flex}
.phase-track span{display:block;height:100%;background:#0a0a0a;border-radius:3mm}
.phase-d{text-align:end;color:#777;font-size:9pt}
footer{position:absolute;bottom:8mm;inset-inline:16mm;display:flex;justify-content:space-between;font-size:8pt;color:#999;border-top:1px solid #eee;padding-top:2mm}
.toolbar{position:sticky;top:0;z-index:5;display:flex;justify-content:center;gap:8px;padding:10px;background:rgba(233,233,233,.9);backdrop-filter:blur(6px)}
.toolbar button{font:inherit;padding:9px 20px;border-radius:999px;border:0;background:#0a0a0a;color:#fff;cursor:pointer}
@media print{html,body{background:#fff}.page{margin:0;box-shadow:none}.toolbar{display:none}}
</style></head><body>
<div class="toolbar"><button onclick="window.print()">${t.print}</button></div>

<section class="page cover">
  <div class="cover-top">
    <div class="eyebrow">${t.proposal}${input.eventName ? ` · ${esc(input.eventName)}` : ""}</div>
    ${isSafeImageDataUrl(o.logo) ? `<img class="logo" src="${esc(o.logo)}" alt="">` : ""}
    <h1>${esc(input.companyName)}</h1>
    <div class="sub">${esc(input.tagline || spec.title)}</div>
  </div>
  <div class="hero">${hero ? `<img src="${hero}" alt="">` : ""}</div>
  <div class="facts">
    <div><span>${t.size}</span><b dir="ltr">${spec.footprint.width} × ${spec.footprint.depth} ${t.m}</b></div>
    <div><span>${t.area}</span><b>${area} ${t.m2}</b></div>
    <div><span>${t.type}</span><b>${esc(t.types[input.boothType])}</b></div>
    <div><span>${t.total}</span><b>${money(c.total, c.currency, lang)}</b></div>
  </div>
  <div class="cover-foot"><span>${[input.city, input.country].filter(Boolean).map(esc).join(lang === "ar" ? "، " : ", ")}</span><span>${t.prepared} ${date}</span></div>
</section>

<section class="page">
  <h2>${t.concept}</h2>
  <p>${esc(spec.conceptSummary)}</p>
  <div class="two">
    <div>
      <h3>${t.palette}</h3>
      <div class="swatches">${(["primary", "secondary", "accent", "neutral"] as const).map((k) => `<div><i style="background:${esc(P[k])}"></i><small>${esc(P[k])}</small></div>`).join("")}</div>
    </div>
    <div>
      <h3>${t.materials}</h3>
      <ul>${materials}</ul>
    </div>
  </div>
  <h3>${t.views}</h3>
  <div class="two views">${views.map((v, i) => `<img class="${i === 0 ? "wide" : ""}" src="${v}" alt="">`).join("")}</div>
  <div class="two" style="margin-top:5mm">
    <div><h3>${t.height}</h3><p><b>${spec.footprint.maxHeight} ${t.m}</b></p></div>
    <div><h3>${t.tier} · ${t.elementsCount}</h3><p><b>${esc(tierLabel)} · ${spec.elements.length}</b></p></div>
  </div>
  ${footer(2)}
</section>

<section class="page">
  <h2>${t.plan}</h2>
  <div class="plan">${inlineSvg(floorPlanSvg(spec, lang))}</div>
  ${footer(3)}
</section>

<section class="page">
  <h2>${t.elevations}</h2>
  <div class="elevs">${elev}</div>
  ${footer(4)}
</section>

<section class="page">
  <h2>${t.cost}</h2>
  <table><thead><tr><th>${t.category}</th><th></th><th class="num">${t.amount}</th><th class="num">${t.share}</th></tr></thead><tbody>${catRows}</tbody></table>
  <div class="totals">
    <div><span>${t.subtotal}</span><span>${money(c.subtotal, c.currency, lang)}</span></div>
    <div><span>${t.contingency} ${c.contingencyPercent}%</span><span>${money((c.subtotal * c.contingencyPercent) / 100, c.currency, lang)}</span></div>
    <div><span>${t.tax} ${c.taxPercent}%</span><span></span></div>
    <div class="grand"><span>${t.grand}</span><span>${money(c.total, c.currency, lang)}</span></div>
  </div>
  ${budgetLine}
  <h3>${t.assumptions}</h3>
  <ul>${c.assumptions.slice(0, 8).map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
  <p class="muted" style="margin-top:4mm;font-size:9pt">${t.disclaimer}</p>
  ${footer(5)}
</section>

<section class="page">
  <h2>${t.timeline}</h2>
  ${phases}
  <p class="muted">${t.days}: ${days} ${t.dayUnit}</p>
  <h3>${t.notes}</h3>
  <ul>${spec.fabricationNotes.slice(0, 10).map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
  <h3>${t.next}</h3>
  <ul>${t.nextSteps.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
  <p class="muted" style="margin-top:8mm;font-size:9pt">${t.by}${o.result.source === "ai" && o.result.model ? ` · ${esc(o.result.model)}` : ""}</p>
  ${footer(6)}
</section>
${o.autoPrint ? `<script>window.addEventListener("load",()=>setTimeout(()=>window.print(),600))</script>` : ""}
</body></html>`;
}
