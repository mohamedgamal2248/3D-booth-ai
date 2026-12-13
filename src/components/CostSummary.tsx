"use client";

import { CATEGORY_LABELS } from "@/lib/cost";
import { localeOf, type Lang } from "@/lib/i18n";
import type { BoothSpec, CostItem } from "@/lib/schema";
import { useLang } from "./LangProvider";

const CATEGORY_EN: Record<CostItem["category"], string> = {
  structure: "Structure & walls",
  flooring: "Flooring",
  graphics: "Graphics & print",
  furniture: "Furniture",
  av_equipment: "Screens & AV",
  lighting: "Lighting",
  electrical: "Electrical",
  labor: "Labor & installation",
  logistics: "Logistics",
  design: "Design",
  space_rental: "Space rental",
  other: "Other",
};

export const categoryLabel = (k: CostItem["category"], lang: Lang) => (lang === "en" ? CATEGORY_EN[k] : CATEGORY_LABELS[k]) ?? k;

/** تنسيق المبلغ بلغة الواجهة (React بيعمل escape للنص) */
export function money(n: number, currency: string, lang: Lang) {
  try {
    return new Intl.NumberFormat(localeOf(lang), { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${Math.round(n).toLocaleString(localeOf(lang))} ${currency}`;
  }
}

export function CostSummary({ spec, budget }: { spec: BoothSpec; budget: number }) {
  const { t, lang } = useLang();
  const c = spec.cost;
  const fm = (n: number) => money(n, c.currency, lang);
  const byCat = new Map<string, number>();
  c.items.forEach((i) => byCat.set(i.category, (byCat.get(i.category) ?? 0) + i.total));
  const cats = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
  const max = cats[0]?.[1] || 1;
  return (
    <div className="cost">
      <div className="cost-head">
        <div>
          <div className="muted small">
            {t(
              `الإجمالي التقديري (شامل احتياطي ${c.contingencyPercent}% وضريبة ${c.taxPercent}%)`,
              `Estimated total (incl. ${c.contingencyPercent}% contingency and ${c.taxPercent}% tax)`,
            )}
          </div>
          <div className="cost-total">{fm(c.total)}</div>
          <div className="muted small">
            {t("قبل الاحتياطي والضريبة:", "Before contingency and tax:")} {fm(c.subtotal)} — {t("تكلفة المتر المربع ≈", "Cost per m² ≈")}{" "}
            {fm(c.total / (spec.footprint.width * spec.footprint.depth))}
          </div>
        </div>
        {budget > 0 && (
          <div className={`badge ${c.total <= budget ? "ok" : "warn"}`}>
            {c.total <= budget ? t("داخل الميزانية", "Within budget") : t(`أعلى من الميزانية بـ ${fm(c.total - budget)}`, `${fm(c.total - budget)} over budget`)}
          </div>
        )}
      </div>
      <div className="bars">
        {cats.map(([k, v]) => (
          <div key={k} className="bar-row">
            <span className="bar-label">{categoryLabel(k as CostItem["category"], lang)}</span>
            <span className="bar">
              <span style={{ width: `${(v / max) * 100}%` }} />
            </span>
            <span className="bar-val">{fm(v)}</span>
          </div>
        ))}
      </div>
      <details>
        <summary>{t(`قائمة المكونات التفصيلية (${c.items.length} بند)`, `Detailed bill of materials (${c.items.length} items)`)}</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t("البند", "Item")}</th>
                <th>{t("الكمية", "Qty")}</th>
                <th>{t("سعر الوحدة", "Unit price")}</th>
                <th>{t("الإجمالي", "Total")}</th>
                <th>{t("النوع", "Type")}</th>
                <th>{t("المصدر", "Source")}</th>
              </tr>
            </thead>
            <tbody>
              {c.items.map((i, idx) => (
                <tr key={idx}>
                  <td>
                    <b>{i.item}</b>
                    <div className="muted small">{i.specification}</div>
                  </td>
                  <td>
                    {i.quantity} {i.unit}
                  </td>
                  <td>{fm(i.unitPrice)}</td>
                  <td>{fm(i.total)}</td>
                  <td>{i.purchaseType === "rent" ? t("إيجار", "Rent") : i.purchaseType === "service" ? t("خدمة", "Service") : t("شراء", "Buy")}</td>
                  <td className="small">
                    {/^https?:\/\//.test(i.source) ? (
                      <a href={i.source} target="_blank" rel="noreferrer">
                        {t("مصدر", "Source")}
                      </a>
                    ) : (
                      i.source
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <details>
        <summary>{t("الافتراضات", "Assumptions")}</summary>
        <ul>
          {c.assumptions.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
