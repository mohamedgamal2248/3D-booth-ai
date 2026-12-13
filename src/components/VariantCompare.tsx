"use client";

import { useMemo } from "react";
import { useLang } from "./LangProvider";
import { analyzeDesign } from "@/lib/analysis";
import { estimateCarbon } from "@/lib/carbon";
import { calcRoi } from "@/lib/roi";
import type { EventPlan } from "@/lib/event";
import type { BoothInput, BoothSpec } from "@/lib/schema";

interface Col {
  key: string;
  label: string;
  spec: BoothSpec;
  input: BoothInput;
}

/** جدول مقارنة البدائل جنب بعض: التكلفة والجودة والعائد والبصمة، مع تمييز الأفضل في كل صف */
export function VariantCompare({ cols, plan, fmt }: { cols: Col[]; plan: EventPlan; fmt: (n: number, cur: string) => string }) {
  const { t, lang } = useLang();
  const data = useMemo(
    () =>
      cols.map((c) => {
        const a = analyzeDesign(c.spec, c.input, lang);
        return {
          ...c,
          cost: c.spec.cost.total,
          score: a.score,
          vis: Math.round(a.visibility * 100),
          open: Math.round(a.openness * 100),
          issues: a.checks.filter((x) => x.level === "error" || x.level === "warn").length,
          co2: estimateCarbon(c.spec, plan.carbon, c.input.eventDays).total,
          roi: Math.round(calcRoi(plan.roi, c.spec.cost.total, c.input.eventDays, plan.carbon.hoursPerDay).roiPct),
          days: c.spec.timelineDays,
          n: c.spec.elements.length,
        };
      }),
    [cols, plan.carbon, plan.roi, lang],
  );
  if (data.length < 2) return null;
  type Row = { label: string; get: (d: (typeof data)[number]) => number; show: (d: (typeof data)[number]) => string; better: "low" | "high" | null };
  const rows: Row[] = [
    { label: t("التكلفة الإجمالية", "Total cost"), get: (d) => d.cost, show: (d) => fmt(d.cost, d.spec.cost.currency), better: "low" },
    { label: t("تقييم التصميم", "Design score"), get: (d) => d.score, show: (d) => `${d.score}/100`, better: "high" },
    { label: t("رؤية الهوية من الممر", "Brand visibility"), get: (d) => d.vis, show: (d) => `${d.vis}%`, better: "high" },
    { label: t("الانفتاح على الممر", "Openness to the aisle"), get: (d) => d.open, show: (d) => `${d.open}%`, better: "high" },
    { label: t("ملاحظات ومشاكل", "Warnings and issues"), get: (d) => d.issues, show: (d) => String(d.issues), better: "low" },
    { label: t("العائد المتوقع", "Expected ROI"), get: (d) => d.roi, show: (d) => `${d.roi >= 0 ? "+" : ""}${d.roi}%`, better: "high" },
    { label: t("البصمة الكربونية", "Carbon footprint"), get: (d) => d.co2, show: (d) => `${(d.co2 / 1000).toFixed(1)} t CO₂e`, better: "low" },
    { label: t("مدة التنفيذ", "Production time"), get: (d) => d.days, show: (d) => `${d.days} ${t("يوم", "days")}`, better: "low" },
    { label: t("عدد العناصر", "Elements"), get: (d) => d.n, show: (d) => String(d.n), better: null },
  ];
  return (
    <div className="table-wrap compare">
      <table>
        <thead>
          <tr>
            <th>{t("المقارنة", "Comparison")}</th>
            {data.map((d) => (
              <th key={d.key}>{d.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const vals = data.map(r.get);
            const best = r.better === "low" ? Math.min(...vals) : r.better === "high" ? Math.max(...vals) : NaN;
            const tie = vals.every((v) => v === vals[0]);
            return (
              <tr key={r.label}>
                <td>{r.label}</td>
                {data.map((d, i) => (
                  <td key={d.key} dir="ltr" className={!tie && vals[i] === best ? "best" : ""}>
                    {r.show(d)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="hint">{t("الأفضل في كل صف بخط عريض. العائد والبصمة محسوبين بإعدادات تبويب «خطة المعرض».", "The best value in each row is bold. ROI and carbon use the settings in the “Event plan” tab.")}</p>
    </div>
  );
}
