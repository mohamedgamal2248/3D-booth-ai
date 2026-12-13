import { CATEGORY_LABELS } from "../cost";
import { dirOf, localeOf, tr, type Lang } from "../i18n";
import type { BoothInput, BoothSpec, CostItem, GenerationResult } from "../schema";
import type { PanelPiece } from "./drawings";

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const CATEGORY_EN: Record<CostItem["category"], string> = {
  structure: "Structure & walls",
  flooring: "Flooring",
  graphics: "Graphics & print",
  furniture: "Furniture",
  av_equipment: "AV equipment",
  lighting: "Lighting",
  electrical: "Electrical",
  labor: "Labor & installation",
  logistics: "Logistics",
  design: "Design",
  space_rental: "Space rental",
  other: "Other",
};
export const categoryLabels = (lang: Lang = "ar") => (lang === "en" ? CATEGORY_EN : CATEGORY_LABELS);

const PURCHASE: Record<string, { ar: string; en: string }> = { buy: { ar: "شراء", en: "Buy" }, rent: { ar: "إيجار", en: "Rent" }, service: { ar: "خدمة", en: "Service" } };

export function formatMoney(n: number, currency: string, lang: Lang = "ar") {
  try {
    return new Intl.NumberFormat(localeOf(lang), { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${Math.round(n).toLocaleString(localeOf(lang))} ${String(currency).replace(/[^A-Za-z\u0600-\u06FF.]/g, "").slice(0, 6)}`;
  }
}

function csvCell(v: unknown) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(rows: unknown[][]) {
  return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}

export function bomCsv(spec: BoothSpec, lang: Lang = "ar") {
  const t = (ar: string, en: string) => tr(lang, ar, en);
  const c = spec.cost;
  const cats = categoryLabels(lang);
  const rows: unknown[][] = [[t("الفئة", "Category"), t("البند", "Item"), t("المواصفات", "Specification"), t("الكمية", "Quantity"), t("الوحدة", "Unit"), `${t("سعر الوحدة", "Unit price")} (${c.currency})`, `${t("الإجمالي", "Total")} (${c.currency})`, t("شراء/إيجار/خدمة", "Buy/Rent/Service"), t("المصدر", "Source")]];
  for (const i of c.items) rows.push([cats[i.category], i.item, i.specification, i.quantity, i.unit, i.unitPrice, i.total, PURCHASE[i.purchaseType]?.[lang] ?? i.purchaseType, i.source]);
  rows.push([], ["", t("الإجمالي الفرعي", "Subtotal"), "", "", "", "", c.subtotal]);
  rows.push(["", `${t("احتياطي", "Contingency")} ${c.contingencyPercent}%`, "", "", "", "", Math.round(c.subtotal * c.contingencyPercent) / 100]);
  rows.push(["", `${t("ضريبة", "Tax")} ${c.taxPercent}%`]);
  rows.push(["", t("الإجمالي النهائي", "Grand total"), "", "", "", "", c.total]);
  return toCsv(rows);
}

export function elementsCsv(spec: BoothSpec, lang: Lang = "ar") {
  const t = (ar: string, en: string) => tr(lang, ar, en);
  const m = t("م", "m");
  const rows: unknown[][] = [["ID", t("النوع", "Type"), t("الاسم", "Name"), `X (${m})`, `Z (${m})`, `Y (${m})`, `${t("العرض", "Width")} (${m})`, `${t("العمق", "Depth")} (${m})`, `${t("الارتفاع", "Height")} (${m})`, t("الدوران°", "Rotation°"), t("اللون", "Color"), t("الخامة", "Material"), t("النص", "Text"), t("جرافيك", "Graphic"), t("ملاحظات", "Notes")]];
  for (const e of spec.elements) rows.push([e.id, e.type, e.label, e.x, e.z, e.y, e.width, e.depth, e.height, e.rotationY, e.color, e.material, e.text, e.graphic ? t("نعم", "Yes") : t("لا", "No"), e.notes]);
  return toCsv(rows);
}

export function cutListCsv(pieces: PanelPiece[], lang: Lang = "ar") {
  const t = (ar: string, en: string) => tr(lang, ar, en);
  const mm = t("مم", "mm");
  const rows: unknown[][] = [[t("العنصر", "Element"), t("الاسم", "Name"), t("الجزء", "Part"), t("الخامة", "Material"), `${t("العرض", "Width")} (${mm})`, `${t("الارتفاع", "Height")} (${mm})`, `${t("السمك", "Thickness")} (${mm})`, t("العدد", "Qty")]];
  for (const p of pieces) rows.push([p.elementId, p.label, p.part, p.material, p.widthMm, p.heightMm, p.thicknessMm, p.qty]);
  return toCsv(rows);
}

/** تقرير HTML قابل للطباعة كـ PDF */
export function reportHtml(spec: BoothSpec, input: BoothInput, meta: Pick<GenerationResult, "source" | "model" | "research">, images: { name: string; dataUrl: string }[], lang: Lang = "ar") {
  const t = (ar: string, en: string) => tr(lang, ar, en);
  const m = t("م", "m");
  const c = spec.cost;
  const cats = categoryLabels(lang);
  const money = (n: number) => formatMoney(n, c.currency, lang);
  const byCat = new Map<string, number>();
  c.items.forEach((i) => byCat.set(i.category, (byCat.get(i.category) ?? 0) + i.total));
  const catRows = [...byCat.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `<tr><td>${esc(cats[k as keyof typeof cats])}</td><td>${money(v)}</td><td>${c.subtotal ? ((v / c.subtotal) * 100).toFixed(1) : "0"}%</td></tr>`)
    .join("");
  const itemRows = c.items
    .map(
      (i) =>
        `<tr><td>${esc(cats[i.category])}</td><td>${esc(i.item)}<div class="muted">${esc(i.specification)}</div></td><td>${i.quantity} ${esc(i.unit)}</td><td>${money(i.unitPrice)}</td><td>${money(i.total)}</td><td class="muted">${/^https?:/.test(i.source) ? `<a href="${esc(i.source)}">${t("مصدر", "Source")}</a>` : esc(i.source)}</td></tr>`,
    )
    .join("");
  const align = lang === "ar" ? "right" : "left";
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${dirOf(lang)}"><head><meta charset="utf-8"><title>${esc(spec.title)} — ${t("ملخص التكلفة", "Cost summary")}</title>
<style>
body{font-family:Tahoma,"Segoe UI",Arial,sans-serif;margin:32px;color:#1d2433;line-height:1.6}
h1{margin:0 0 4px}h2{border-bottom:2px solid ${spec.palette.primary};padding-bottom:4px;margin-top:32px}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{border:1px solid #dde2ea;padding:6px 8px;text-align:${align};vertical-align:top}
th{background:#f3f5f8}.muted{color:#6b7280;font-size:12px}.total{font-size:22px;font-weight:bold;color:${spec.palette.primary}}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.grid img{width:100%;border:1px solid #dde2ea;border-radius:8px}
.chips span{display:inline-block;width:28px;height:28px;border-radius:6px;margin-inline-end:6px;border:1px solid #ccc;vertical-align:middle}
@media print{body{margin:12mm}a{color:inherit}}
@media (max-width:600px){body{margin:14px}.grid{grid-template-columns:1fr}table{font-size:12px}}
</style></head><body>
<h1>${esc(spec.title)}</h1>
<div class="muted">${esc(input.eventName || "")} ${esc(input.city || "")} ${esc(input.country)} — ${spec.footprint.width}×${spec.footprint.depth} ${m}${t("، أقصى ارتفاع", ", max height")} ${spec.footprint.maxHeight} ${m} — ${meta.source === "ai" ? `${t("تصميم بالذكاء الاصطناعي", "AI design")} (${esc(meta.model || "")})` : t("محرك التصميم المحلي", "Local design engine")}</div>
<p>${esc(spec.conceptSummary)}</p>
<div class="chips">${Object.values(spec.palette)
    .map((p) => `<span style="background:${esc(p)}" title="${esc(p)}"></span>`)
    .join("")}</div>
${images.length ? `<h2>${t("المناظير", "Views")}</h2><div class="grid">${images.map((i) => `<img src="${esc(i.dataUrl)}" alt="${esc(i.name)}">`).join("")}</div>` : ""}
<h2>${t("ملخص التكلفة التقديرية", "Estimated cost summary")}</h2>
<table><tr><th>${t("الفئة", "Category")}</th><th>${t("الإجمالي", "Total")}</th><th>${t("النسبة", "Share")}</th></tr>${catRows}</table>
<p>${t("الإجمالي الفرعي", "Subtotal")}: <b>${money(c.subtotal)}</b> — ${t("احتياطي", "contingency")} ${c.contingencyPercent}% — ${t("ضريبة", "tax")} ${c.taxPercent}%</p>
<p class="total">${t("الإجمالي التقديري", "Estimated total")}: ${money(c.total)}</p>
${input.budget ? `<p>${t("الميزانية المحددة", "Budget")}: ${money(input.budget)} — ${c.total <= input.budget ? t("✅ داخل الميزانية", "✅ Within budget") : t("⚠️ أعلى من الميزانية", "⚠️ Over budget")}</p>` : ""}
<h2>${t("قائمة المكونات والتكلفة (BOM)", "Bill of materials (BOM)")}</h2>
<table><tr><th>${t("الفئة", "Category")}</th><th>${t("البند", "Item")}</th><th>${t("الكمية", "Qty")}</th><th>${t("سعر الوحدة", "Unit price")}</th><th>${t("الإجمالي", "Total")}</th><th>${t("المصدر", "Source")}</th></tr>${itemRows}</table>
<h2>${t("الافتراضات", "Assumptions")}</h2><ul>${c.assumptions.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
<h2>${t("ملاحظات التصنيع", "Fabrication notes")}</h2><ul>${spec.fabricationNotes.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
<p>${t("المدة التقديرية للتنفيذ", "Estimated production time")}: ${spec.timelineDays} ${t("يوم", "days")}.</p>
${meta.research.length ? `<h2>${t("مصادر البحث", "Research sources")}</h2><ul>${meta.research.map((r) => `<li><a href="${esc(r.url)}">${esc(r.title)}</a></li>`).join("")}</ul>` : ""}
</body></html>`;
}
