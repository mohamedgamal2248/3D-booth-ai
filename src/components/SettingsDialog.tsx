"use client";

import { useEffect, useState } from "react";
import { PROVIDERS, presetFor } from "@/lib/ai/providers";
import type { AiProvider, ProviderId } from "@/lib/ai/types";
import { tr, type Lang } from "@/lib/i18n";
import { Icon } from "./Icon";
import { useLang } from "./LangProvider";

/** نموذج الصور الواقعية ثابت: muse-image-1.0 عبر Meta API */
export const IMAGE_MODEL = "muse-image-1.0";

const PROVIDER_TEXT: Record<AiProvider, { name?: [string, string]; desc: [string, string] }> = {
  claude: { desc: ["تصميم + بحث على الويب عن أسعار المكونات", "Design + web search for component prices"] },
  meta: { desc: ["نماذج Muse عبر Chat Completions", "Muse models via Chat Completions"] },
  custom: { name: ["مزوّد متوافق (OpenAI-compatible)", "OpenAI-compatible provider"], desc: ["أي API بصيغة Chat Completions", "Any Chat Completions API"] },
};

export interface ProviderConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
  models: string[];
}

export interface AiSettings {
  provider: ProviderId;
  remember: boolean;
  configs: Record<AiProvider, ProviderConfig>;
}

export const DEFAULT_SETTINGS: AiSettings = {
  provider: "auto",
  remember: true,
  configs: {
    claude: { apiKey: "", model: "", baseUrl: presetFor("claude").baseUrl, models: [] },
    meta: { apiKey: "", model: "", baseUrl: presetFor("meta").baseUrl, models: [] },
    custom: { apiKey: "", model: "", baseUrl: "", models: [] },
  },
};

/** الجزء اللي بيتبعت للسيرفر مع كل طلب */
export function providerPayload(s: AiSettings) {
  if (s.provider === "auto" || s.provider === "rules") return { provider: s.provider };
  const c = s.configs[s.provider];
  return { provider: s.provider, apiKey: c.apiKey, model: c.model, baseUrl: c.baseUrl };
}

const providerName = (p: AiProvider, lang: Lang) => {
  const n = PROVIDER_TEXT[p].name;
  return n ? tr(lang, n[0], n[1]) : presetFor(p).name;
};

export function providerLabel(s: AiSettings, serverKeys: Record<AiProvider, boolean>, lang: Lang = "ar") {
  if (s.provider === "rules") return tr(lang, "المحرك المحلي", "Local engine");
  if (s.provider === "auto") {
    const p = (["claude", "meta", "custom"] as AiProvider[]).find((k) => serverKeys[k]);
    return p ? `${tr(lang, "تلقائي", "Auto")} · ${providerName(p, lang)}` : tr(lang, "تلقائي · المحرك المحلي", "Auto · Local engine");
  }
  const c = s.configs[s.provider];
  return c.model || presetFor(s.provider).defaultModel || presetFor(s.provider).name;
}

interface Props {
  open: boolean;
  value: AiSettings;
  serverKeys: Record<AiProvider, boolean>;
  onClose: () => void;
  onSave: (s: AiSettings) => void;
}

export function SettingsDialog({ open, value, serverKeys, onClose, onSave }: Props) {
  const { t, lang, setLang } = useLang();
  const [s, setS] = useState(value);
  const [showKey, setShowKey] = useState(false);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (open) {
      setS(value);
      setMsg(null);
    }
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);

  if (!open) return null;
  const active = s.provider === "claude" || s.provider === "meta" || s.provider === "custom" ? s.provider : null;
  const preset = active ? presetFor(active) : null;
  const cfg = active ? s.configs[active] : null;
  const setCfg = (patch: Partial<ProviderConfig>) => active && setS({ ...s, configs: { ...s.configs, [active]: { ...s.configs[active], ...patch } } });

  async function refresh() {
    if (!active || !cfg) return;
    setLoading(true);
    setMsg(null);
    try {
      const res = await fetch("/api/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: { provider: active, apiKey: cfg.apiKey, baseUrl: cfg.baseUrl } }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      const models: string[] = j.models ?? [];
      const pick = cfg.model && models.includes(cfg.model) ? cfg.model : models.find((m) => preset?.suggestedModels.includes(m)) || models[0] || cfg.model;
      setCfg({ models, model: pick });
      setMsg({ ok: true, text: models.length ? t(`تم جلب ${models.length} موديل`, `Fetched ${models.length} models`) : t("الاتصال نجح بس مفيش موديلات راجعة", "Connected, but no models were returned") });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setLoading(false);
    }
  }

  const options: { id: ProviderId; title: string; sub: string }[] = [
    { id: "auto", title: t("تلقائي", "Auto"), sub: t("أول مزوّد مضبوط على السيرفر", "First provider configured on the server") },
    ...PROVIDERS.map((p) => ({
      id: p.id as ProviderId,
      title: providerName(p.id, lang),
      sub: serverKeys[p.id] ? t("مضبوط على السيرفر ✓", "Configured on the server ✓") : t(...PROVIDER_TEXT[p.id].desc),
    })),
    { id: "rules", title: t("بدون AI", "No AI"), sub: t("محرك القواعد المحلي — مجاني وفوري", "Local rules engine — free and instant") },
  ];
  const modelList = cfg ? [...new Set([...(cfg.models.length ? cfg.models : preset!.suggestedModels), ...(cfg.model ? [cfg.model] : [])])] : [];

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <header className="modal-head">
          <h2 id="settings-title">{t("الإعدادات", "Settings")}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={t("إغلاق", "Close")}>
            <Icon name="x" />
          </button>
        </header>

        <div className="modal-body">
          <div className="field-label">{t("لغة الموقع", "Language")}</div>
          <div className="seg full" role="radiogroup" aria-label={t("لغة الموقع", "Language")}>
            {(["ar", "en"] as const).map((l) => (
              <button key={l} type="button" role="radio" aria-checked={lang === l} className={lang === l ? "on" : ""} onClick={() => setLang(l)}>
                {l === "ar" ? "العربية" : "English"}
              </button>
            ))}
          </div>

          <div className="field-label">{t("مزوّد الذكاء الاصطناعي", "AI provider")}</div>
          <div className="provider-grid">
            {options.map((o) => (
              <button key={o.id} className={`provider-card ${s.provider === o.id ? "on" : ""}`} onClick={() => setS({ ...s, provider: o.id })}>
                <span className="radio" />
                <span>
                  <b>{o.title}</b>
                  <small>{o.sub}</small>
                </span>
              </button>
            ))}
          </div>

          {active && cfg && preset && (
            <div className="provider-config">
              <label className="field" htmlFor="set-base">
                <span>Base URL</span>
                <input
                  id="set-base"
                  dir="ltr"
                  value={cfg.baseUrl}
                  readOnly={!preset.baseUrlEditable}
                  placeholder="https://api.example.com/v1"
                  onChange={(e) => setCfg({ baseUrl: e.target.value })}
                />
                {!preset.baseUrlEditable && <small className="hint">{t(`جاهز تلقائياً لـ ${preset.name}`, `Preset for ${preset.name}`)}</small>}
              </label>

              <label className="field" htmlFor="set-key">
                <span>{t("مفتاح الـ API", "API key")} {serverKeys[active] && <em className="hint">{t("(اختياري — فيه مفتاح على السيرفر)", "(optional — the server has a key)")}</em>}</span>
                <div className="input-row">
                  <input
                    id="set-key"
                    dir="ltr"
                    type={showKey ? "text" : "password"}
                    autoComplete="off"
                    value={cfg.apiKey}
                    placeholder={preset.keyPlaceholder}
                    onChange={(e) => setCfg({ apiKey: e.target.value })}
                  />
                  <button className="btn ghost sm" type="button" onClick={() => setShowKey(!showKey)}>
                    {showKey ? t("إخفاء", "Hide") : t("إظهار", "Show")}
                  </button>
                </div>
              </label>

              <div className="field">
                <span>{t("الموديل", "Model")}</span>
                <div className="input-row">
                  <select id="set-model" dir="ltr" value={cfg.model} onChange={(e) => setCfg({ model: e.target.value })}>
                    <option value="">{preset.defaultModel ? t(`الافتراضي (${preset.defaultModel})`, `Default (${preset.defaultModel})`) : t("— اختار موديل —", "— Choose a model —")}</option>
                    {modelList.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <button className="btn sm" type="button" onClick={refresh} disabled={loading || (!cfg.apiKey && !serverKeys[active])}>
                    <Icon name="refresh" className={loading ? "spin" : ""} /> {t("تحديث", "Refresh")}
                  </button>
                </div>
                {msg && <small className={msg.ok ? "ok-text" : "err-text"}>{msg.text}</small>}
                {!cfg.models.length && !msg && <small className="hint">{t("حط المفتاح ودوس «تحديث» عشان تجيب كل الموديلات المتاحة لحسابك.", "Enter your key and press “Refresh” to load every model on your account.")}</small>}
              </div>
              <label className="field" htmlFor="set-model-custom">
                <span>{t("أو اكتب اسم الموديل يدوياً", "Or type a model ID")}</span>
                <input id="set-model-custom" dir="ltr" value={cfg.model} placeholder={preset.defaultModel || "model-id"} onChange={(e) => setCfg({ model: e.target.value })} />
              </label>
            </div>
          )}

          <div className="field">
            <span>{t("نموذج الصور الواقعية", "Image model (photoreal renders)")}</span>
            <input id="set-image-model" dir="ltr" value={IMAGE_MODEL} readOnly aria-readonly="true" />
            <small className="hint">
              {t(
                "ثابت ومش قابل للتغيير. الصور الواقعية بتستخدم مفتاح Meta (Muse) من الإعدادات أو من السيرفر.",
                "Fixed and cannot be changed. Photoreal renders use the Meta (Muse) API key from these settings or the server.",
              )}
            </small>
          </div>

          <label className="check" htmlFor="set-remember">
            <input id="set-remember" type="checkbox" checked={s.remember} onChange={(e) => setS({ ...s, remember: e.target.checked })} />
            <span>{t("تذكّر الإعدادات والمفتاح على الجهاز ده (بيتخزن في المتصفح بس)", "Remember settings and key on this device (stored in this browser only)")}</span>
          </label>
          <p className="hint">{t("المفتاح بيتبعت لسيرفر الموقع وقت الطلب فقط، ومش بيتسجل أو يتخزن على السيرفر.", "The key is sent to this site’s server only during a request; it is never logged or stored there.")}</p>
        </div>

        <footer className="modal-foot">
          <button className="btn ghost" onClick={onClose}>
            {t("إلغاء", "Cancel")}
          </button>
          <button className="btn primary" onClick={() => onSave(s)}>
            <Icon name="check" /> {t("حفظ", "Save")}
          </button>
        </footer>
      </div>
    </div>
  );
}
