"use client";

import { FEATURES, STYLES, type BoothInput } from "@/lib/schema";
import type { ProviderId } from "@/lib/ai/types";

export const FEATURE_LABELS: Record<(typeof FEATURES)[number], string> = {
  reception_counter: "كاونتر استقبال",
  screens: "شاشات عرض",
  storage_room: "غرفة تخزين",
  meeting_area: "منطقة اجتماعات",
  product_shelves: "أرفف منتجات",
  hanging_sign: "يافطة معلقة",
  lightbox: "لايت بوكس",
  raised_floor: "أرضية مرفوعة",
  plants: "نباتات ديكور",
  brochure_stand: "ستاند بروشورات",
  totem: "توتم إعلاني",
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

export interface ProviderSettings {
  provider: ProviderId;
  apiKey: string;
  model: string;
  baseUrl: string;
}

interface Props {
  value: BoothInput;
  onChange: (v: BoothInput) => void;
  logo: string | null;
  onLogo: (dataUrl: string | null) => void;
  provider: ProviderSettings;
  onProvider: (p: ProviderSettings) => void;
  serverKeys: { claude: boolean; meta: boolean };
  busy: boolean;
  onSubmit: () => void;
  onImport: (file: File) => void;
}

const META_MODELS = ["muse-spark-1.3", "muse-spark-1.1", "muse-wonder-1.0", "muse-ember-1.0"];

export function BoothForm({ value: v, onChange, logo, onLogo, provider, onProvider, serverKeys, busy, onSubmit, onImport }: Props) {
  const set = <K extends keyof BoothInput>(k: K, val: BoothInput[K]) => onChange({ ...v, [k]: val });
  const num = (s: string, d: number) => (Number.isFinite(parseFloat(s)) ? parseFloat(s) : d);
  const toggle = (f: (typeof FEATURES)[number]) =>
    set("features", v.features.includes(f) ? v.features.filter((x) => x !== f) : [...v.features, f]);

  const keyNeeded =
    (provider.provider === "claude" && !serverKeys.claude) || (provider.provider === "meta" && !serverKeys.meta);

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <section>
        <h3>بيانات الشركة</h3>
        <label>
          اسم الشركة *
          <input required value={v.companyName} onChange={(e) => set("companyName", e.target.value)} placeholder="مثال: نوفا تك" />
        </label>
        <label>
          الشعار النصي (Tagline)
          <input value={v.tagline} onChange={(e) => set("tagline", e.target.value)} placeholder="حلول ذكية لمستقبل أفضل" />
        </label>
        <label>
          المجال / الصناعة
          <input value={v.industry} onChange={(e) => set("industry", e.target.value)} placeholder="تكنولوجيا، عقارات، أغذية…" />
        </label>
        <label>
          اللوجو (PNG/SVG اختياري)
          <input
            type="file"
            accept="image/png,image/jpeg,image/svg+xml,image/webp"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return onLogo(null);
              const r = new FileReader();
              r.onload = () => onLogo(String(r.result));
              r.readAsDataURL(f);
            }}
          />
        </label>
        {logo && (
          <div className="logo-preview">
            <img src={logo} alt="logo" />
            <button type="button" className="link" onClick={() => onLogo(null)}>
              إزالة
            </button>
          </div>
        )}
        <div className="row3">
          {(["primary", "secondary", "accent"] as const).map((k) => (
            <label key={k} className="color">
              {k === "primary" ? "اللون الأساسي" : k === "secondary" ? "الثانوي" : "المميز"}
              <input type="color" value={v.colors[k]} onChange={(e) => set("colors", { ...v.colors, [k]: e.target.value })} />
            </label>
          ))}
        </div>
      </section>

      <section>
        <h3>المقاسات والأبعاد</h3>
        <div className="row3">
          <label>
            العرض (م)
            <input type="number" step="0.1" min={2} max={30} value={v.width} onChange={(e) => set("width", num(e.target.value, v.width))} />
          </label>
          <label>
            العمق (م)
            <input type="number" step="0.1" min={2} max={30} value={v.depth} onChange={(e) => set("depth", num(e.target.value, v.depth))} />
          </label>
          <label>
            أقصى ارتفاع (م)
            <input type="number" step="0.1" min={2.2} max={8} value={v.height} onChange={(e) => set("height", num(e.target.value, v.height))} />
          </label>
        </div>
        <div className="muted small">المساحة: {Math.round(v.width * v.depth * 100) / 100} م²</div>
        <label>
          نوع البوث
          <select value={v.boothType} onChange={(e) => set("boothType", e.target.value as BoothInput["boothType"])}>
            <option value="inline">داخلي Inline (جهة واحدة مفتوحة)</option>
            <option value="corner">ركني Corner (جهتين مفتوحتين)</option>
            <option value="peninsula">شبه جزيرة Peninsula (3 جهات)</option>
            <option value="island">جزيرة Island (4 جهات)</option>
          </select>
        </label>
        <label>
          الأسلوب
          <select value={v.style} onChange={(e) => set("style", e.target.value as BoothInput["style"])}>
            {STYLES.map((s) => (
              <option key={s} value={s}>
                {STYLE_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section>
        <h3>المواصفات والمكونات</h3>
        <div className="chips-grid">
          {FEATURES.map((f) => (
            <label key={f} className={`chip ${v.features.includes(f) ? "on" : ""}`}>
              <input type="checkbox" checked={v.features.includes(f)} onChange={() => toggle(f)} />
              {FEATURE_LABELS[f]}
            </label>
          ))}
        </div>
        <div className="row3">
          <label>
            عدد الشاشات
            <input type="number" min={0} max={8} value={v.screensCount} onChange={(e) => set("screensCount", Math.round(num(e.target.value, 1)))} />
          </label>
          <label>
            سعة الزوار
            <input type="number" min={0} max={200} value={v.visitorsCapacity} onChange={(e) => set("visitorsCapacity", Math.round(num(e.target.value, 10)))} />
          </label>
          <label>
            أيام المعرض
            <input type="number" min={1} max={30} value={v.eventDays} onChange={(e) => set("eventDays", Math.round(num(e.target.value, 3)))} />
          </label>
        </div>
        <label>
          ملاحظات وتعليمات إضافية
          <textarea rows={3} value={v.notes} onChange={(e) => set("notes", e.target.value)} placeholder="مثال: نحتاج منطقة تجربة منتج، الإضاءة دافئة، تجنب اللون الأحمر…" />
        </label>
      </section>

      <section>
        <h3>الموقع والميزانية</h3>
        <div className="row2">
          <label>
            الدولة
            <input value={v.country} onChange={(e) => set("country", e.target.value)} placeholder="Egypt / السعودية / UAE" />
          </label>
          <label>
            المدينة
            <input value={v.city} onChange={(e) => set("city", e.target.value)} placeholder="القاهرة" />
          </label>
        </div>
        <label>
          اسم المعرض / الإيفنت
          <input value={v.eventName} onChange={(e) => set("eventName", e.target.value)} placeholder="Cairo ICT" />
        </label>
        <div className="row2">
          <label>
            الميزانية (اختياري)
            <input type="number" min={0} value={v.budget || ""} onChange={(e) => set("budget", num(e.target.value, 0))} />
          </label>
          <label>
            العملة (اختياري)
            <input value={v.currency} maxLength={5} onChange={(e) => set("currency", e.target.value.toUpperCase())} placeholder="تلقائي حسب الدولة" />
          </label>
        </div>
      </section>

      <section>
        <h3>محرك الذكاء الاصطناعي</h3>
        <label>
          المزوّد (Provider)
          <select value={provider.provider} onChange={(e) => onProvider({ ...provider, provider: e.target.value as ProviderId, model: "" })}>
            <option value="auto">تلقائي</option>
            <option value="claude">Anthropic Claude {serverKeys.claude ? "✓" : ""}</option>
            <option value="meta">Meta Model API — Muse {serverKeys.meta ? "✓" : ""}</option>
            <option value="rules">بدون AI (محرك القواعد المحلي)</option>
          </select>
        </label>
        {(provider.provider === "claude" || provider.provider === "meta") && (
          <>
            <label>
              مفتاح الـ API {keyNeeded ? "*" : "(اختياري — مضبوط على السيرفر)"}
              <input
                type="password"
                autoComplete="off"
                value={provider.apiKey}
                required={keyNeeded}
                onChange={(e) => onProvider({ ...provider, apiKey: e.target.value })}
                placeholder={provider.provider === "meta" ? "LLM_…" : "sk-ant-…"}
              />
            </label>
            <label>
              الموديل
              {provider.provider === "meta" ? (
                <>
                  <input list="meta-models" value={provider.model} onChange={(e) => onProvider({ ...provider, model: e.target.value })} placeholder="muse-spark-1.3" />
                  <datalist id="meta-models">
                    {META_MODELS.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </>
              ) : (
                <input value={provider.model} onChange={(e) => onProvider({ ...provider, model: e.target.value })} placeholder="claude-opus-5-5" />
              )}
            </label>
            {provider.provider === "meta" && (
              <label>
                Base URL
                <input value={provider.baseUrl} onChange={(e) => onProvider({ ...provider, baseUrl: e.target.value })} placeholder="https://api.meta.ai/v1" />
              </label>
            )}
            <div className="muted small">المفتاح بيتبعت للسيرفر بتاعك بس وقت التوليد، ومش بيتخزن.</div>
          </>
        )}
      </section>

      <button className="primary big" disabled={busy}>
        {busy ? "جاري التصميم…" : "✨ صمّم البوث بالذكاء الاصطناعي"}
      </button>
      <label className="import">
        أو استورد مشروع سابق (booth-project.json)
        <input type="file" accept="application/json,.json" onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])} />
      </label>
    </form>
  );
}
