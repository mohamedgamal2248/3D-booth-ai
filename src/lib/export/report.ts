import { CATEGORY_LABELS } from "../cost";
import type { BoothInput, BoothSpec, GenerationResult } from "../schema";
import type { PanelPiece } from "./drawings";

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function formatMoney(n: number, currency: string) {
  try {
    return new Intl.NumberFormat("ar-EG", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${Math.round(n).toLocaleString("ar-EG")} ${String(currency).replace(/[^A-Za-z\u0600-\u06FF.]/g, "").slice(0, 6)}`;
  }
}

function csvCell(v: unknown) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(rows: unknown[][]) {
  return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}

export function bomCsv(spec: BoothSpec) {
  const c = spec.cost;
  const rows: unknown[][] = [["الفئة", "البند", "المواصفات", "الكمية", "الوحدة", `سعر الوحدة (${c.currency})`, `الإجمالي (${c.currency})`, "شراء/إيجار/خدمة", "المصدر"]];
  for (const i of c.items) rows.push([CATEGORY_LABELS[i.category], i.item, i.specification, i.quantity, i.unit, i.unitPrice, i.total, i.purchaseType, i.source]);
  rows.push([], ["", "الإجمالي الفرعي", "", "", "", "", c.subtotal]);
  rows.push(["", `احتياطي ${c.contingencyPercent}%`, "", "", "", "", Math.round(c.subtotal * c.contingencyPercent) / 100]);
  rows.push(["", `ضريبة ${c.taxPercent}%`]);
  rows.push(["", "الإجمالي النهائي", "", "", "", "", c.total]);
  return toCsv(rows);
}

export function elementsCsv(spec: BoothSpec) {
  const rows: unknown[][] = [["ID", "النوع", "الاسم", "X (م)", "Z (م)", "Y (م)", "العرض (م)", "العمق (م)", "الارتفاع (م)", "الدوران°", "اللون", "الخامة", "النص", "جرافيك", "ملاحظات"]];
  for (const e of spec.elements) rows.push([e.id, e.type, e.label, e.x, e.z, e.y, e.width, e.depth, e.height, e.rotationY, e.color, e.material, e.text, e.graphic ? "نعم" : "لا", e.notes]);
  return toCsv(rows);
}

export function cutListCsv(pieces: PanelPiece[]) {
  const rows: unknown[][] = [["العنصر", "الاسم", "الجزء", "الخامة", "العرض (مم)", "الارتفاع (مم)", "السمك (مم)", "العدد"]];
  for (const p of pieces) rows.push([p.elementId, p.label, p.part, p.material, p.widthMm, p.heightMm, p.thicknessMm, p.qty]);
  return toCsv(rows);
}

/** تقرير HTML قابل للطباعة كـ PDF */
export function reportHtml(spec: BoothSpec, input: BoothInput, meta: Pick<GenerationResult, "source" | "model" | "research">, images: { name: string; dataUrl: string }[]) {
  const c = spec.cost;
  const byCat = new Map<string, number>();
  c.items.forEach((i) => byCat.set(i.category, (byCat.get(i.category) ?? 0) + i.total));
  const catRows = [...byCat.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `<tr><td>${CATEGORY_LABELS[k as keyof typeof CATEGORY_LABELS]}</td><td>${formatMoney(v, c.currency)}</td><td>${((v / c.subtotal) * 100).toFixed(1)}%</td></tr>`)
    .join("");
  const itemRows = c.items
    .map(
      (i) =>
        `<tr><td>${esc(CATEGORY_LABELS[i.category])}</td><td>${esc(i.item)}<div class="muted">${esc(i.specification)}</div></td><td>${i.quantity} ${esc(i.unit)}</td><td>${formatMoney(i.unitPrice, c.currency)}</td><td>${formatMoney(i.total, c.currency)}</td><td class="muted">${/^https?:/.test(i.source) ? `<a href="${esc(i.source)}">مصدر</a>` : esc(i.source)}</td></tr>`,
    )
    .join("");
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(spec.title)} — ملخص التكلفة</title>
<style>
body{font-family:Tahoma,"Segoe UI",Arial,sans-serif;margin:32px;color:#1d2433;line-height:1.6}
h1{margin:0 0 4px}h2{border-bottom:2px solid ${spec.palette.primary};padding-bottom:4px;margin-top:32px}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{border:1px solid #dde2ea;padding:6px 8px;text-align:right;vertical-align:top}
th{background:#f3f5f8}.muted{color:#6b7280;font-size:12px}.total{font-size:22px;font-weight:bold;color:${spec.palette.primary}}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.grid img{width:100%;border:1px solid #dde2ea;border-radius:8px}
.chips span{display:inline-block;width:28px;height:28px;border-radius:6px;margin-left:6px;border:1px solid #ccc;vertical-align:middle}
@media print{body{margin:12mm}a{color:inherit}}
</style></head><body>
<h1>${esc(spec.title)}</h1>
<div class="muted">${esc(input.eventName || "")} ${esc(input.city || "")} ${esc(input.country)} — ${spec.footprint.width}×${spec.footprint.depth} م، أقصى ارتفاع ${spec.footprint.maxHeight} م — ${meta.source === "ai" ? `تصميم بالذكاء الاصطناعي (${esc(meta.model || "")})` : "محرك التصميم المحلي"}</div>
<p>${esc(spec.conceptSummary)}</p>
<div class="chips">${Object.values(spec.palette)
    .map((p) => `<span style="background:${p}" title="${p}"></span>`)
    .join("")}</div>
${images.length ? `<h2>المناظير</h2><div class="grid">${images.map((i) => `<img src="${i.dataUrl}" alt="${esc(i.name)}">`).join("")}</div>` : ""}
<h2>ملخص التكلفة التقديرية</h2>
<table><tr><th>الفئة</th><th>الإجمالي</th><th>النسبة</th></tr>${catRows}</table>
<p>الإجمالي الفرعي: <b>${formatMoney(c.subtotal, c.currency)}</b> — احتياطي ${c.contingencyPercent}% — ضريبة ${c.taxPercent}%</p>
<p class="total">الإجمالي التقديري: ${formatMoney(c.total, c.currency)}</p>
${input.budget ? `<p>الميزانية المحددة: ${formatMoney(input.budget, c.currency)} — ${c.total <= input.budget ? "✅ داخل الميزانية" : "⚠️ أعلى من الميزانية"}</p>` : ""}
<h2>قائمة المكونات والتكلفة (BOM)</h2>
<table><tr><th>الفئة</th><th>البند</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th><th>المصدر</th></tr>${itemRows}</table>
<h2>الافتراضات</h2><ul>${c.assumptions.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
<h2>ملاحظات التصنيع</h2><ul>${spec.fabricationNotes.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
<p>المدة التقديرية للتنفيذ: ${spec.timelineDays} يوم.</p>
${meta.research.length ? `<h2>مصادر البحث</h2><ul>${meta.research.map((r) => `<li><a href="${esc(r.url)}">${esc(r.title)}</a></li>`).join("")}</ul>` : ""}
</body></html>`;
}
