"use client";

import { useMemo, useState } from "react";
import { Icon } from "./Icon";
import { useLang } from "./LangProvider";
import { downloadBlob } from "@/lib/download";
import { STRUCTURES, TOUCH_KINDS, TOUCH_PLACES, TRANSPORTS, TRAVEL_MODES, type CarbonInput, type EventPlan, type RoiInput, type Touchpoint } from "@/lib/event";
import { qrMatrix, qrSvg, touchpointTarget } from "@/lib/qr";
import { autoDealValue, calcRoi } from "@/lib/roi";
import { carbonTips, estimateCarbon } from "@/lib/carbon";
import { eventTasks, fmtDate, offsetLabel, taskDate, tasksCsv, tasksIcs } from "@/lib/timeline";
import type { BoothInput, BoothSpec } from "@/lib/schema";

type Sub = "qr" | "roi" | "carbon" | "timeline";

interface Props {
  plan: EventPlan;
  onChange: (p: EventPlan) => void;
  spec: BoothSpec;
  input: BoothInput;
  fmt: (n: number, currency: string) => string;
  /** السعة المريحة من التحليل */
  capacity?: number;
}

const uid = () => Math.random().toString(36).slice(2, 8);

export function EventPanel({ plan, onChange, spec, input, fmt, capacity }: Props) {
  const { t, lang } = useLang();
  const [sub, setSub] = useState<Sub>("qr");
  const cur = spec.cost.currency;
  const set = (patch: Partial<EventPlan>) => onChange({ ...plan, ...patch });

  return (
    <div className="event">
      <div className="seg event-seg" role="tablist">
        {(
          [
            ["qr", "qr", t("أكواد QR", "QR codes")],
            ["roi", "coins", t("العائد", "ROI")],
            ["carbon", "leaf", t("الاستدامة", "Sustainability")],
            ["timeline", "calendar", t("الجدول الزمني", "Timeline")],
          ] as [Sub, string, string][]
        ).map(([k, ic, l]) => (
          <button key={k} role="tab" aria-selected={sub === k} className={sub === k ? "on" : ""} onClick={() => setSub(k)}>
            <Icon name={ic} size={14} /> {l}
          </button>
        ))}
      </div>
      {sub === "qr" && <QrSection plan={plan} set={set} input={input} />}
      {sub === "roi" && <RoiSection roi={plan.roi} setRoi={(r) => set({ roi: { ...plan.roi, ...r } })} spec={spec} input={input} fmt={(n) => fmt(n, cur)} cur={cur} hours={plan.carbon.hoursPerDay} capacity={capacity} />}
      {sub === "carbon" && <CarbonSection c={plan.carbon} setC={(c) => set({ carbon: { ...plan.carbon, ...c } })} spec={spec} days={input.eventDays} />}
      {sub === "timeline" && <TimelineSection plan={plan} set={set} spec={spec} input={input} />}
      <p className="hint event-note">{t("البيانات دي بتتحفظ في المتصفح بتاعك بس، ومش بتتبعت مع رابط المشاركة.", "This data is saved only in your browser and is not included in share links.")}</p>
    </div>
  );
}

/* ---------------------------- QR ---------------------------- */

function QrSection({ plan, set, input }: { plan: EventPlan; set: (p: Partial<EventPlan>) => void; input: BoothInput }) {
  const { t, lang } = useLang();
  const ctx = { companyName: input.companyName, eventName: input.eventName, lang };
  const update = (id: string, p: Partial<Touchpoint>) => set({ touchpoints: plan.touchpoints.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  const kinds: Record<Touchpoint["kind"], [string, string]> = {
    url: [t("رابط (نموذج، كتالوج، موقع)", "Link (form, catalogue, site)"), "forms.gle/… · example.com/catalog"],
    whatsapp: [t("واتساب", "WhatsApp"), "+20 100 000 0000"],
    email: [t("إيميل", "Email"), "sales@company.com"],
    vcard: [t("كارت تواصل (vCard)", "Contact card (vCard)"), "+971 50 000 0000"],
  };
  const places: Record<Touchpoint["place"], string> = { counter: t("على الكاونتر", "On the counter"), totem: t("على التوتم", "On the totem"), print: t("طباعة منفصلة", "Separate print") };
  const codes = useMemo(
    () =>
      plan.touchpoints.map((tp) => {
        const target = touchpointTarget(tp, ctx);
        const m = target ? qrMatrix(target) : null;
        return { tp, target, svg: m ? qrSvg(m, { title: tp.label || input.companyName, sub: input.companyName, sizeMm: tp.place === "print" ? 150 : 100 }) : null };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan.touchpoints, input.companyName, input.eventName, lang],
  );
  const slug = (input.companyName || "booth").replace(/[^\w؀-ۿ]+/g, "-").slice(0, 30);
  const zipAll = async () => {
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    codes.forEach((c, i) => c.svg && zip.file(`qr-${i + 1}-${c.tp.id}.svg`, c.svg));
    downloadBlob(await zip.generateAsync({ type: "blob" }), `${slug}-qr-codes.zip`);
  };
  const ready = codes.filter((c) => c.svg).length;

  return (
    <div className="qr-sec">
      <p className="hint">
        {t(
          "كود مستقل لكل نقطة تفاعل في البوث. روابط المواقع بتاخد وسوم UTM عشان Google Analytics يقولك أنهي مكان جاب الزيارة. لجمع بيانات الزوار استخدم نموذج Google Forms أو Typeform، أو واتساب مباشرة.",
          "One code per touchpoint. Website links get UTM tags so Google Analytics shows which spot drove each visit. To capture visitor details, link a Google Forms or Typeform form, or WhatsApp.",
        )}
      </p>
      <div className="qr-list">
        {codes.map(({ tp, target, svg }) => (
          <div key={tp.id} className={`qr-item ${svg ? "" : "empty"}`}>
            <div className="qr-thumb" dangerouslySetInnerHTML={svg ? { __html: svg.replace(/<\?xml[^>]*\?>\s*/, "").replace(/width="[\d.]+mm" height="[\d.]+mm"/, 'width="100%"') } : undefined}>
              {svg ? undefined : <Icon name="qr" size={34} />}
            </div>
            <div className="qr-fields">
              <div className="grid2">
                <label className="field">
                  {t("الاسم على الكود", "Label")}
                  <input value={tp.label} maxLength={60} onChange={(e) => update(tp.id, { label: e.target.value })} />
                </label>
                <label className="field">
                  {t("النوع", "Type")}
                  <select value={tp.kind} onChange={(e) => update(tp.id, { kind: e.target.value as Touchpoint["kind"] })}>
                    {TOUCH_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {kinds[k][0]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="field">
                {tp.kind === "url" ? t("الرابط", "URL") : tp.kind === "email" ? t("الإيميل", "Email") : t("رقم الموبايل بالكود الدولي", "Phone with country code")}
                <input dir="ltr" value={tp.value} maxLength={500} placeholder={kinds[tp.kind][1]} inputMode={tp.kind === "url" ? "url" : tp.kind === "email" ? "email" : "tel"} onChange={(e) => update(tp.id, { value: e.target.value })} />
              </label>
              <div className="qr-row">
                <select aria-label={t("المكان", "Placement")} value={tp.place} onChange={(e) => update(tp.id, { place: e.target.value as Touchpoint["place"] })}>
                  {TOUCH_PLACES.map((p) => (
                    <option key={p} value={p}>
                      {places[p]}
                    </option>
                  ))}
                </select>
                {tp.kind === "url" && (
                  <label className="check">
                    <input type="checkbox" checked={tp.utm} onChange={(e) => update(tp.id, { utm: e.target.checked })} /> UTM
                  </label>
                )}
                <span className="grow" />
                {svg && (
                  <button className="icon-btn" title={t("تنزيل SVG للطباعة", "Download print SVG")} aria-label={t("تنزيل", "Download")} onClick={() => downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `${slug}-qr-${tp.id}.svg`)}>
                    <Icon name="download" size={15} />
                  </button>
                )}
                <button className="icon-btn" title={t("حذف", "Delete")} aria-label={t("حذف", "Delete")} onClick={() => set({ touchpoints: plan.touchpoints.filter((x) => x.id !== tp.id) })}>
                  <Icon name="trash" size={15} />
                </button>
              </div>
              {target ? (
                <span className="qr-target" dir="ltr" title={target}>
                  {target.split("\n")[0]}
                </span>
              ) : tp.value.trim() ? (
                <span className="qr-target bad">{t("القيمة مش صحيحة", "Invalid value")}</span>
              ) : null}
            </div>
          </div>
        ))}
      </div>
      <div className="qr-actions">
        <button className="btn sm" disabled={plan.touchpoints.length >= 8} onClick={() => set({ touchpoints: [...plan.touchpoints, { id: uid(), label: t("نقطة جديدة", "New touchpoint"), kind: "url", value: "", utm: true, place: "print" }] })}>
          <Icon name="plus" size={14} /> {t("نقطة تفاعل", "Touchpoint")}
        </button>
        <button className="btn sm" disabled={!ready} onClick={zipAll}>
          <Icon name="download" size={14} /> {t(`كل الأكواد (${ready}) ZIP`, `All codes (${ready}) ZIP`)}
        </button>
        <label className="check">
          <input type="checkbox" checked={plan.showQrOnBooth} onChange={(e) => set({ showQrOnBooth: e.target.checked })} /> {t("اعرض الأكواد على البوث في الـ 3D", "Show codes on the booth in 3D")}
        </label>
      </div>
      <p className="hint">{t("مقاس الطباعة: حوالي 1 سم لكل 10 سم مسافة مسح. يعني 10 سم للمسح من متر، و20 سم من مترين. اختبر كل كود بموبايلين قبل الطباعة.", "Print size: about 1 cm per 10 cm of scanning distance — 10 cm to scan from 1 m, 20 cm from 2 m. Test every code on two phones before printing.")}</p>
    </div>
  );
}

/* ---------------------------- العائد ---------------------------- */

function NumField({ label, value, onChange, suffix, step = 1, placeholder }: { label: string; value: number; onChange: (v: number) => void; suffix?: string; step?: number; placeholder?: string }) {
  return (
    <label className="field">
      {label}
      <span className="num-input">
        <input type="number" inputMode="decimal" min={0} step={step} value={value || ""} placeholder={placeholder ?? "0"} onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))} />
        {suffix && <i>{suffix}</i>}
      </span>
    </label>
  );
}

function RoiSection({ roi, setRoi, spec, input, fmt, cur, hours, capacity }: { roi: RoiInput; setRoi: (r: Partial<RoiInput>) => void; spec: BoothSpec; input: BoothInput; fmt: (n: number) => string; cur: string; hours: number; capacity?: number }) {
  const { t } = useLang();
  const r = calcRoi(roi, spec.cost.total, input.eventDays, hours);
  const funnel: [string, number][] = [
    [t("مرّوا قدام البوث", "Passed the booth"), r.passersBy],
    [t("اتفاعلوا", "Engaged"), r.engaged],
    [t("عملاء محتملين", "Leads"), r.leads],
    [t("صفقات", "Deals"), r.deals],
  ];
  const max = Math.max(1, r.passersBy);
  return (
    <div className="roi">
      <div className="roi-grid">
        <div>
          <h4>{t("تكاليف المشاركة غير البوث", "Participation costs beyond the booth")}</h4>
          <div className="grid2">
            <NumField label={t("إيجار المساحة", "Space rental")} value={roi.spaceRental} onChange={(v) => setRoi({ spaceRental: v })} suffix={cur} />
            <NumField label={t("الشحن", "Shipping")} value={roi.shipping} onChange={(v) => setRoi({ shipping: v })} suffix={cur} />
            <NumField label={t("السفر والإقامة", "Travel and hotels")} value={roi.travel} onChange={(v) => setRoi({ travel: v })} suffix={cur} />
            <NumField label={t("الفريق والمرتبات", "Staff costs")} value={roi.staff} onChange={(v) => setRoi({ staff: v })} suffix={cur} />
            <NumField label={t("هدايا وبروشورات", "Giveaways and print")} value={roi.giveaways} onChange={(v) => setRoi({ giveaways: v })} suffix={cur} />
            <NumField label={t("تسويق قبل وبعد", "Pre/post-show marketing")} value={roi.marketing} onChange={(v) => setRoi({ marketing: v })} suffix={cur} />
          </div>
          <h4>{t("توقعات الزوار", "Visitor assumptions")}</h4>
          <div className="grid2">
            <NumField label={t("زوار بيعدّوا قدام البوث يومياً", "Visitors passing per day")} value={roi.visitorsPerDay} onChange={(v) => setRoi({ visitorsPerDay: v })} />
            <NumField label={t("نسبة اللي بيتفاعلوا", "Engagement rate")} value={roi.engagementPct} onChange={(v) => setRoi({ engagementPct: Math.min(100, v) })} suffix="%" />
            <NumField label={t("منهم بيسيبوا بياناتهم", "Of those, leave details")} value={roi.leadPct} onChange={(v) => setRoi({ leadPct: Math.min(100, v) })} suffix="%" />
            <NumField label={t("نسبة الإغلاق (صفقات)", "Close rate (deals)")} value={roi.closePct} onChange={(v) => setRoi({ closePct: Math.min(100, v) })} suffix="%" />
          </div>
          <NumField label={t("متوسط قيمة الصفقة", "Average deal value")} value={roi.dealValue} onChange={(v) => setRoi({ dealValue: v })} suffix={cur} placeholder={`${t("تلقائي", "Auto")}: ${autoDealValue(spec.cost.total)}`} />
        </div>
        <div className="roi-out">
          <div className={`roi-big ${r.roiPct >= 0 ? "pos" : "neg"}`}>
            <span>{t("العائد المتوقع ROI", "Expected ROI")}</span>
            <b dir="ltr">
              {r.roiPct >= 0 ? "+" : ""}
              {Math.round(r.roiPct)}%
            </b>
            <small>{t("(الإيراد − الاستثمار) ÷ الاستثمار", "(Revenue − Investment) ÷ Investment")}</small>
          </div>
          <div className="summary-strip roi-stats">
            <div className="stat">
              <span>{t("إجمالي الاستثمار", "Total investment")}</span>
              <b>{fmt(r.investment)}</b>
            </div>
            <div className="stat">
              <span>{t("الإيراد المتوقع", "Expected revenue")}</span>
              <b>{fmt(r.revenue)}</b>
            </div>
            <div className="stat">
              <span>{t("تكلفة العميل المحتمل", "Cost per lead")}</span>
              <b>{r.leads ? fmt(r.costPerLead) : "—"}</b>
            </div>
            <div className="stat">
              <span>{t("صفقات لتغطية التكلفة", "Deals to break even")}</span>
              <b>{r.breakEvenDeals}</b>
            </div>
          </div>
          <div className="funnel">
            {funnel.map(([l, v]) => (
              <div key={l} className="funnel-row">
                <span>{l}</span>
                <div className="bar">
                  <span style={{ width: `${Math.max(1.5, (v / max) * 100)}%` }} />
                </div>
                <b>{v.toLocaleString()}</b>
              </div>
            ))}
          </div>
          <ul className="plain small roi-notes">
            <li>{t(`البوث نفسه ${fmt(r.boothCost)} + تكاليف تانية ${fmt(r.extras)}.`, `Booth ${fmt(r.boothCost)} + other costs ${fmt(r.extras)}.`)}</li>
            <li>
              {t(`وقت الذروة: حوالي ${r.peakPerHour} زائر متفاعل في الساعة، يعني محتاج ${r.staffNeeded} موظفين في البوث.`, `Peak: about ${r.peakPerHour} engaged visitors per hour — plan for ${r.staffNeeded} staff on the stand.`)}
              {capacity != null && r.peakPerHour > capacity * 2 ? t(` السعة المريحة للبوث حوالي ${capacity} زائر في نفس الوقت، فكّر في مساحة أكبر.`, ` The booth comfortably holds about ${capacity} visitors at once — consider more space.`) : ""}
            </li>
            <li>{t("مرجع شائع: متوسط تكلفة العميل المحتمل في المعارض حوالي 283 دولار.", "Common benchmark: the average trade-show lead costs about $283.")}</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------- الاستدامة ---------------------------- */

function CarbonSection({ c, setC, spec, days }: { c: CarbonInput; setC: (c: Partial<CarbonInput>) => void; spec: BoothSpec; days: number }) {
  const { t, lang } = useLang();
  const r = estimateCarbon(spec, c, days);
  const tips = carbonTips(spec, c, days, lang);
  const labels: Record<string, string> = {
    materials: t("الخامات والتصنيع", "Materials and fabrication"),
    transport: t("شحن البوث", "Booth freight"),
    travel: t("سفر الفريق", "Team travel"),
    energy: t("كهرباء أيام المعرض", "Show-day electricity"),
    waste: t("المخلفات", "Waste"),
  };
  const structures: Record<CarbonInput["structure"], string> = { custom: t("تصنيع مخصص", "Custom-built"), modular: t("نظام معياري", "Modular system"), rented: t("مستأجر بالكامل", "Fully rented") };
  const transports: Record<CarbonInput["transport"], string> = { truck: t("بري", "Road"), sea: t("بحري", "Sea"), air: t("جوي", "Air") };
  const travels: Record<CarbonInput["travelMode"], string> = { local: t("فريق محلي", "Local team"), car: t("عربية", "Car"), train: t("قطر", "Train"), flight: t("طيران", "Flight") };
  const max = Math.max(1, ...r.parts.map((p) => p.kg));
  const tonnes = (kg: number) => (kg >= 1000 ? `${(kg / 1000).toFixed(1)} ${t("طن", "t")}` : `${kg} ${t("كجم", "kg")}`);
  return (
    <div className="roi">
      <div className="roi-grid">
        <div>
          <span className="field-label">{t("الهيكل", "Structure")}</span>
          <div className="seg full">
            {STRUCTURES.map((k) => (
              <button key={k} className={c.structure === k ? "on" : ""} onClick={() => setC({ structure: k })}>
                {structures[k]}
              </button>
            ))}
          </div>
          {c.structure !== "rented" && <NumField label={t("هيتستخدم في كام معرض؟", "How many shows will it be used at?")} value={c.reuse} onChange={(v) => setC({ reuse: Math.max(1, Math.min(50, Math.round(v) || 1)) })} />}
          <span className="field-label">{t("الشحن", "Freight")}</span>
          <div className="seg full">
            {TRANSPORTS.map((k) => (
              <button key={k} className={c.transport === k ? "on" : ""} onClick={() => setC({ transport: k })}>
                {transports[k]}
              </button>
            ))}
          </div>
          <div className="grid2">
            <NumField label={t("مسافة الشحن (اتجاه واحد)", "Freight distance (one way)")} value={c.distanceKm} onChange={(v) => setC({ distanceKm: Math.min(40000, v) })} suffix={t("كم", "km")} />
            <NumField label={t("ساعات التشغيل يومياً", "Opening hours per day")} value={c.hoursPerDay} onChange={(v) => setC({ hoursPerDay: Math.max(1, Math.min(24, v)) })} />
            <NumField label={t("عدد الفريق المسافر", "Travelling staff")} value={c.staff} onChange={(v) => setC({ staff: Math.min(200, Math.round(v)) })} />
            <label className="field">
              {t("وسيلة السفر", "Travel mode")}
              <select value={c.travelMode} onChange={(e) => setC({ travelMode: e.target.value as CarbonInput["travelMode"] })}>
                {TRAVEL_MODES.map((k) => (
                  <option key={k} value={k}>
                    {travels[k]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {c.travelMode !== "local" && <NumField label={t("مسافة السفر (اتجاه واحد)", "Travel distance (one way)")} value={c.travelKm} onChange={(v) => setC({ travelKm: Math.min(40000, v) })} suffix={t("كم", "km")} />}
        </div>
        <div className="roi-out">
          <div className="carbon-head">
            <div className={`grade g-${r.grade}`} aria-label={t(`تقييم ${r.grade}`, `Grade ${r.grade}`)}>
              {r.grade}
            </div>
            <div>
              <b>{tonnes(r.total)} CO₂e</b>
              <span>
                {r.perM2} {t("كجم/م² للبوث نفسه", "kg/m² for the booth itself")} · {t("الوزن", "Weight")} ≈ {tonnes(r.massKg)} · {r.kwh} {t("كيلووات ساعة", "kWh")}
              </span>
              <span>{t(`يعادل تقريباً ${Math.round(r.total / 0.17).toLocaleString()} كم بالعربية`, `Roughly ${Math.round(r.total / 0.17).toLocaleString()} km by car`)}</span>
            </div>
          </div>
          <div className="funnel">
            {r.parts.map((p) => (
              <div key={p.key} className="funnel-row">
                <span>{labels[p.key]}</span>
                <div className="bar">
                  <span style={{ width: `${Math.max(1.5, (p.kg / max) * 100)}%` }} />
                </div>
                <b>{tonnes(p.kg)}</b>
              </div>
            ))}
          </div>
          {tips.length > 0 && (
            <>
              <h4>{t("إزاي تقلل البصمة", "How to cut the footprint")}</h4>
              <ul className="tips">
                {tips.map((tip) => (
                  <li key={tip.text}>
                    <span>{tip.text}</span>
                    {tip.saveKg > 0 && <b>−{tonnes(tip.saveKg)}</b>}
                    {tip.patch && (
                      <button className="link-btn" onClick={() => setC(tip.patch!)}>
                        {t("طبّق", "Apply")}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="hint">{t("تقدير تقريبي للمقارنة بين الخيارات، مبني على متوسطات عوامل انبعاث الخامات والنقل. مش شهادة رسمية.", "A rough estimate for comparing options, based on average material and transport emission factors. Not a certified figure.")}</p>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------- الجدول الزمني ---------------------------- */

function TimelineSection({ plan, set, spec, input }: { plan: EventPlan; set: (p: Partial<EventPlan>) => void; spec: BoothSpec; input: BoothInput }) {
  const { t, lang } = useLang();
  const tasks = useMemo(() => eventTasks(spec, input, plan.carbon, lang), [spec, input, plan.carbon, lang]);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const doneCount = tasks.filter((x) => plan.done.includes(x.id)).length;
  const toggle = (id: string) => set({ done: plan.done.includes(id) ? plan.done.filter((d) => d !== id) : [...plan.done, id] });
  const phases: [string, string][] = [
    ["before", t("قبل المعرض", "Before the show")],
    ["during", t("أثناء المعرض", "During the show")],
    ["after", t("بعد المعرض", "After the show")],
  ];
  const slug = (input.companyName || "booth").replace(/[^\w؀-ۿ]+/g, "-").slice(0, 30);
  return (
    <div className="timeline">
      <div className="timeline-head">
        <label className="field">
          {t("أول يوم في المعرض", "First show day")}
          <input type="date" value={plan.date} onChange={(e) => set({ date: e.target.value })} />
        </label>
        <label className="field">
          {t("رقم البوث", "Booth number")}
          <input value={plan.booth} maxLength={20} placeholder="B-24" onChange={(e) => set({ booth: e.target.value })} />
        </label>
        <div className="timeline-actions">
          <span className="muted small">
            {doneCount}/{tasks.length} {t("مهمة خلصت", "tasks done")}
          </span>
          <button className="btn sm" disabled={!plan.date} title={plan.date ? undefined : t("حدد تاريخ المعرض الأول", "Set the show date first")} onClick={() => downloadBlob(new Blob([tasksIcs(tasks, plan.date, `${input.companyName} · ${input.eventName || t("المعرض", "Show")}`)], { type: "text/calendar" }), `${slug}-event-plan.ics`)}>
            <Icon name="calendar" size={14} /> {t("أضف للتقويم", "Add to calendar")}
          </button>
          <button className="btn sm" onClick={() => downloadBlob(new Blob([tasksCsv(tasks, plan.date, plan.done, lang)], { type: "text/csv" }), `${slug}-event-plan.csv`)}>
            <Icon name="download" size={14} /> CSV
          </button>
        </div>
      </div>
      {phases.map(([ph, title]) => (
        <div key={ph} className="phase">
          <h4>{title}</h4>
          <ul className="tasks">
            {tasks
              .filter((x) => x.phase === ph)
              .map((x) => {
                const d = taskDate(plan.date, x.offset);
                const done = plan.done.includes(x.id);
                const late = !!d && !done && d.getTime() < today.getTime();
                return (
                  <li key={x.id} className={`${done ? "done" : ""} ${late ? "late" : ""}`}>
                    <label>
                      <input type="checkbox" checked={done} onChange={() => toggle(x.id)} />
                      <span>
                        <b>{x.title}</b>
                        <small>{x.detail}</small>
                      </span>
                    </label>
                    <span className="when">
                      {d ? fmtDate(d, lang) : offsetLabel(x.offset, lang)}
                      {late && <em>{t("متأخرة", "Overdue")}</em>}
                    </span>
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </div>
  );
}
