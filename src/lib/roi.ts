import type { RoiInput } from "./event";

/* ------------------------------------------------------------------ */
/*  حاسبة العائد: ROI = (الإيراد المتوقع − الاستثمار) ÷ الاستثمار        */
/*  قمع الزوار: زوار القاعة قدام البوث ← اللي اتفاعلوا ← عملاء محتملين ← صفقات */
/* ------------------------------------------------------------------ */

export interface RoiResult {
  boothCost: number;
  extras: number;
  investment: number;
  passersBy: number;
  engaged: number;
  leads: number;
  deals: number;
  dealValue: number;
  revenue: number;
  /** نسبة مئوية، ممكن تكون سالبة */
  roiPct: number;
  costPerLead: number;
  breakEvenDeals: number;
  /** عدد الزوار المتفاعلين في الساعة وقت الذروة (تقريباً 1.6× المتوسط) */
  peakPerHour: number;
  staffNeeded: number;
}

/** قيمة صفقة افتراضية لو المستخدم ما حددش: 25% من تكلفة البوث مقرّبة */
export function autoDealValue(boothCost: number) {
  const v = Math.max(100, boothCost * 0.25);
  const p = Math.pow(10, Math.floor(Math.log10(v)) - 1);
  return Math.round(v / p) * p;
}

export function calcRoi(r: RoiInput, boothCost: number, days: number, hoursPerDay = 9): RoiResult {
  const extras = r.spaceRental + r.shipping + r.travel + r.staff + r.giveaways + r.marketing;
  const investment = boothCost + extras;
  const passersBy = Math.round(r.visitorsPerDay * days);
  const engaged = Math.round((passersBy * r.engagementPct) / 100);
  const leads = Math.round((engaged * r.leadPct) / 100);
  const deals = Math.round(((leads * r.closePct) / 100) * 10) / 10;
  const dealValue = r.dealValue || autoDealValue(boothCost);
  const revenue = deals * dealValue;
  const roiPct = investment > 0 ? ((revenue - investment) / investment) * 100 : 0;
  const costPerLead = leads > 0 ? investment / leads : 0;
  const breakEvenDeals = dealValue > 0 ? Math.ceil(investment / dealValue) : 0;
  const perHour = days > 0 ? engaged / days / Math.max(1, hoursPerDay) : 0;
  const peakPerHour = Math.round(perHour * 1.6);
  // الموظف الواحد بيتعامل مع حوالي 4–6 محادثات في الساعة
  const staffNeeded = Math.max(2, Math.ceil(peakPerHour / 5));
  return { boothCost, extras, investment, passersBy, engaged, leads, deals, dealValue, revenue, roiPct, costPerLead, breakEvenDeals, peakPerHour, staffNeeded };
}
