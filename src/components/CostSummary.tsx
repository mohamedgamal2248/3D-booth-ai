"use client";

import { CATEGORY_LABELS } from "@/lib/cost";
import { formatMoney } from "@/lib/export/report";
import type { BoothSpec } from "@/lib/schema";

export function CostSummary({ spec, budget }: { spec: BoothSpec; budget: number }) {
  const c = spec.cost;
  const byCat = new Map<string, number>();
  c.items.forEach((i) => byCat.set(i.category, (byCat.get(i.category) ?? 0) + i.total));
  const cats = [...byCat.entries()].sort((a, b) => b[1] - a[1]);
  const max = cats[0]?.[1] || 1;
  return (
    <div className="cost">
      <div className="cost-head">
        <div>
          <div className="muted small">الإجمالي التقديري (شامل احتياطي {c.contingencyPercent}% وضريبة {c.taxPercent}%)</div>
          <div className="cost-total">{formatMoney(c.total, c.currency)}</div>
          <div className="muted small">
            قبل الاحتياطي والضريبة: {formatMoney(c.subtotal, c.currency)} — تكلفة المتر المربع ≈{" "}
            {formatMoney(c.total / (spec.footprint.width * spec.footprint.depth), c.currency)}
          </div>
        </div>
        {budget > 0 && (
          <div className={`badge ${c.total <= budget ? "ok" : "warn"}`}>
            {c.total <= budget ? "داخل الميزانية" : `أعلى من الميزانية بـ ${formatMoney(c.total - budget, c.currency)}`}
          </div>
        )}
      </div>
      <div className="bars">
        {cats.map(([k, v]) => (
          <div key={k} className="bar-row">
            <span className="bar-label">{CATEGORY_LABELS[k as keyof typeof CATEGORY_LABELS]}</span>
            <span className="bar">
              <span style={{ width: `${(v / max) * 100}%`, background: spec.palette.primary }} />
            </span>
            <span className="bar-val">{formatMoney(v, c.currency)}</span>
          </div>
        ))}
      </div>
      <details>
        <summary>قائمة المكونات التفصيلية ({c.items.length} بند)</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>البند</th>
                <th>الكمية</th>
                <th>سعر الوحدة</th>
                <th>الإجمالي</th>
                <th>النوع</th>
                <th>المصدر</th>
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
                  <td>{formatMoney(i.unitPrice, c.currency)}</td>
                  <td>{formatMoney(i.total, c.currency)}</td>
                  <td>{i.purchaseType === "rent" ? "إيجار" : i.purchaseType === "service" ? "خدمة" : "شراء"}</td>
                  <td className="small">
                    {/^https?:\/\//.test(i.source) ? (
                      <a href={i.source} target="_blank" rel="noreferrer">
                        مصدر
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
        <summary>الافتراضات</summary>
        <ul>
          {c.assumptions.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
