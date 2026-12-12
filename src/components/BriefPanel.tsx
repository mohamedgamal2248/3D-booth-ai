"use client";

import { useState } from "react";
import { FEATURES, STYLES, TIERS, type BoothInput } from "@/lib/schema";
import { TIER_INFO } from "@/lib/variants";
import { TEMPLATES } from "@/lib/templates";
import { Icon } from "./Icon";

export const FEATURE_LABELS: Record<(typeof FEATURES)[number], string> = {
  reception_counter: "كاونتر استقبال",
  screens: "شاشات عرض",
  storage_room: "غرفة تخزين",
  meeting_area: "منطقة اجتماعات",
  product_shelves: "أرفف منتجات",
  hanging_sign: "يافطة معلقة",
  lightbox: "لايت بوكس",
  raised_floor: "أرضية مرفوعة",
  plants: "نباتات",
  brochure_stand: "بروشورات",
  totem: "توتم",
  spotlights: "سبوت لايت",
};

const STYLE_LABELS: Record<(typeof STYLES)[number], string> = {
  modern: "عصري",
  minimal: "بسيط",
  luxury: "فاخر",
  tech: "تقني",
  natural: "طبيعي",
  industrial: "صناعي",
};

const TYPES: { id: BoothInput["boothType"]; label: string; open: string }[] = [
  { id: "inline", label: "داخلي", open: "M4 20h16" },
  { id: "corner", label: "ركني", open: "M4 20h16M20 4v16" },
  { id: "peninsula", label: "شبه جزيرة", open: "M4 20h16M20 4v16M4 4v16" },
  { id: "island", label: "جزيرة", open: "M4 20h16M20 4v16M4 4v16M4 4h16" },
];

interface Props {
  value: BoothInput;
  onChange: (v: BoothInput) => void;
  logo: string | null;
  onLogo: (dataUrl: string | null) => void;
  flash: Set<string>;
  onImportBrand: (url: string) => Promise<boolean>;
  onTemplate: (patch: Partial<BoothInput>, label: string) => void;
}

export function BriefPanel({ value: v, onChange, logo, onLogo, flash, onImportBrand, onTemplate }: Props) {
  const [site, setSite] = useState("");
  const [importing, setImporting] = useState(false);
  const set = <K extends keyof BoothInput>(k: K, val: BoothInput[K]) => onChange({ ...v, [k]: val });
  const num = (s: string, d: number) => (Number.isFinite(parseFloat(s)) ? parseFloat(s) : d);
  const f = (k: string) => (flash.has(k) ? "flash" : "");
  const toggle = (x: (typeof FEATURES)[number]) => set("features", v.features.includes(x) ? v.features.filter((y) => y !== x) : [...v.features, x]);

  return (
    <div className="brief">
      <section className="templates">
        <h4>ابدأ من قالب</h4>
        <div className="tpl-row">
          {TEMPLATES.map((t) => (
            <button key={t.id} onClick={() => onTemplate(t.patch, t.label)} title={t.desc}>
              <b>{t.label}</b>
              <span>{t.desc}</span>
            </button>
          ))}
        </div>
      </section>
      <section>
        <h4>الشركة</h4>
        <form
          className="import-site"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!site.trim() || importing) return;
            setImporting(true);
            const ok = await onImportBrand(site.trim());
            setImporting(false);
            if (ok) setSite("");
          }}
        >
          <Icon name="link" size={16} />
          <input dir="ltr" value={site} onChange={(e) => setSite(e.target.value)} placeholder="company.com" aria-label="رابط موقع الشركة" inputMode="url" />
          <button className="btn sm primary" disabled={!site.trim() || importing}>
            {importing ? <Icon name="refresh" className="spin" size={14} /> : <Icon name="sparkles" size={14} />} {importing ? "جاري…" : "استيراد الهوية"}
          </button>
        </form>
        <p className="hint import-hint">حط رابط موقع شركتك ونسحب الاسم والشعار والألوان واللوجو تلقائياً.</p>
        <label className={`field ${f("companyName")}`} htmlFor="b-name">
          <span>اسم الشركة</span>
          <input id="b-name" value={v.companyName} onChange={(e) => set("companyName", e.target.value)} />
        </label>
        <label className={`field ${f("tagline")}`} htmlFor="b-tag">
          <span>الشعار (Tagline)</span>
          <input id="b-tag" value={v.tagline} onChange={(e) => set("tagline", e.target.value)} />
        </label>
        <label className={`field ${f("industry")}`} htmlFor="b-ind">
          <span>المجال</span>
          <input id="b-ind" value={v.industry} onChange={(e) => set("industry", e.target.value)} />
        </label>
        <div className="logo-row">
          <label className="logo-drop" htmlFor="b-logo">
            {logo ? <img src={logo} alt="اللوجو" /> : <Icon name="image" size={20} />}
            <span>{logo ? "تغيير اللوجو" : "رفع اللوجو"}</span>
          </label>
          <input
            id="b-logo"
            type="file"
            hidden
            accept="image/png,image/jpeg,image/svg+xml,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const r = new FileReader();
              r.onload = () => onLogo(String(r.result));
              r.readAsDataURL(file);
              e.target.value = "";
            }}
          />
          {logo && (
            <button className="btn ghost sm" onClick={() => onLogo(null)}>
              إزالة
            </button>
          )}
        </div>
        <div className={`swatches ${f("colors")}`}>
          {(["primary", "secondary", "accent"] as const).map((k) => (
            <label key={k} className="swatch-input" htmlFor={`b-c-${k}`}>
              <input id={`b-c-${k}`} type="color" value={v.colors[k]} onChange={(e) => set("colors", { ...v.colors, [k]: e.target.value })} />
              <span>{k === "primary" ? "أساسي" : k === "secondary" ? "ثانوي" : "مميز"}</span>
              <code dir="ltr">{v.colors[k]}</code>
            </label>
          ))}
        </div>
      </section>

      <section>
        <h4>المساحة</h4>
        <div className="grid3">
          {(
            [
              ["width", "العرض", 2, 30],
              ["depth", "العمق", 2, 30],
              ["height", "الارتفاع", 2.2, 8],
            ] as const
          ).map(([k, l, min, max]) => (
            <label key={k} className={`field ${f(k)}`} htmlFor={`b-${k}`}>
              <span>{l} (م)</span>
              <input id={`b-${k}`} type="number" step="0.1" min={min} max={max} value={v[k]} onChange={(e) => set(k, num(e.target.value, v[k]))} />
            </label>
          ))}
        </div>
        <div className="area-note">{Math.round(v.width * v.depth * 100) / 100} م² مساحة</div>
        <div className={`type-grid ${f("boothType")}`}>
          {TYPES.map((t) => (
            <button key={t.id} className={v.boothType === t.id ? "on" : ""} onClick={() => set("boothType", t.id)}>
              <svg viewBox="0 0 24 24" width="30" height="30" fill="none" strokeWidth="1.5">
                <rect x="4" y="4" width="16" height="16" stroke="currentColor" opacity="0.9" />
                <path d={t.open} stroke="var(--bg-elev)" strokeWidth="3" />
              </svg>
              <span>{t.label}</span>
            </button>
          ))}
        </div>
        <div className={`tier-row ${f("tier")}`}>
          {TIERS.map((t) => (
            <button key={t} className={v.tier === t ? "on" : ""} onClick={() => set("tier", t)} title={TIER_INFO[t].desc}>
              <b>{TIER_INFO[t].label}</b>
              <span>{"$".repeat(TIERS.indexOf(t) + 1)}</span>
            </button>
          ))}
        </div>
        <div className={`seg full ${f("style")}`}>
          {STYLES.map((s) => (
            <button key={s} className={v.style === s ? "on" : ""} onClick={() => set("style", s)}>
              {STYLE_LABELS[s]}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h4>المكونات</h4>
        <div className={`chips ${f("features")}`}>
          {FEATURES.map((x) => (
            <button key={x} className={`chip ${v.features.includes(x) ? "on" : ""}`} onClick={() => toggle(x)}>
              {v.features.includes(x) && <Icon name="check" size={12} />}
              {FEATURE_LABELS[x]}
            </button>
          ))}
        </div>
        <div className="grid3">
          <label className={`field ${f("screensCount")}`} htmlFor="b-scr">
            <span>الشاشات</span>
            <input id="b-scr" type="number" min={0} max={8} value={v.screensCount} onChange={(e) => set("screensCount", Math.round(num(e.target.value, 1)))} />
          </label>
          <label className={`field ${f("visitorsCapacity")}`} htmlFor="b-vis">
            <span>الزوار</span>
            <input id="b-vis" type="number" min={0} max={200} value={v.visitorsCapacity} onChange={(e) => set("visitorsCapacity", Math.round(num(e.target.value, 10)))} />
          </label>
          <label className={`field ${f("eventDays")}`} htmlFor="b-days">
            <span>الأيام</span>
            <input id="b-days" type="number" min={1} max={30} value={v.eventDays} onChange={(e) => set("eventDays", Math.round(num(e.target.value, 3)))} />
          </label>
        </div>
      </section>

      <section>
        <h4>الموقع والميزانية</h4>
        <div className="grid2">
          <label className={`field ${f("country")}`} htmlFor="b-country">
            <span>الدولة</span>
            <input id="b-country" value={v.country} onChange={(e) => set("country", e.target.value)} />
          </label>
          <label className={`field ${f("city")}`} htmlFor="b-city">
            <span>المدينة</span>
            <input id="b-city" value={v.city} onChange={(e) => set("city", e.target.value)} />
          </label>
        </div>
        <label className={`field ${f("eventName")}`} htmlFor="b-event">
          <span>المعرض / الإيفنت</span>
          <input id="b-event" value={v.eventName} onChange={(e) => set("eventName", e.target.value)} />
        </label>
        <div className="grid2">
          <label className={`field ${f("budget")}`} htmlFor="b-budget">
            <span>الميزانية</span>
            <input id="b-budget" type="number" min={0} value={v.budget || ""} placeholder="اختياري" onChange={(e) => set("budget", num(e.target.value, 0))} />
          </label>
          <label className={`field ${f("currency")}`} htmlFor="b-cur">
            <span>العملة</span>
            <input id="b-cur" dir="ltr" maxLength={5} value={v.currency} placeholder="تلقائي" onChange={(e) => set("currency", e.target.value.toUpperCase())} />
          </label>
        </div>
        <label className={`field ${f("notes")}`} htmlFor="b-notes">
          <span>تعليمات إضافية</span>
          <textarea id="b-notes" rows={3} value={v.notes} onChange={(e) => set("notes", e.target.value)} placeholder="إضاءة دافئة، منطقة تجربة منتج…" />
        </label>
      </section>
    </div>
  );
}
