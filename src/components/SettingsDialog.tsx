"use client";

import { useEffect, useState } from "react";
import { PROVIDERS, presetFor } from "@/lib/ai/providers";
import type { AiProvider, ProviderId } from "@/lib/ai/types";
import { Icon } from "./Icon";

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

export function providerLabel(s: AiSettings, serverKeys: Record<AiProvider, boolean>) {
  if (s.provider === "rules") return "المحرك المحلي";
  if (s.provider === "auto") {
    const p = (["claude", "meta", "custom"] as AiProvider[]).find((k) => serverKeys[k]);
    return p ? `تلقائي · ${presetFor(p).name}` : "تلقائي · المحرك المحلي";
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
      setMsg({ ok: true, text: models.length ? `تم جلب ${models.length} موديل` : "الاتصال نجح بس مفيش موديلات راجعة" });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setLoading(false);
    }
  }

  const options: { id: ProviderId; title: string; sub: string }[] = [
    { id: "auto", title: "تلقائي", sub: "أول مزوّد مضبوط على السيرفر" },
    ...PROVIDERS.map((p) => ({ id: p.id as ProviderId, title: p.name, sub: serverKeys[p.id] ? "مضبوط على السيرفر ✓" : p.description })),
    { id: "rules", title: "بدون AI", sub: "محرك القواعد المحلي — مجاني وفوري" },
  ];
  const modelList = cfg ? [...new Set([...(cfg.models.length ? cfg.models : preset!.suggestedModels), ...(cfg.model ? [cfg.model] : [])])] : [];

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <header className="modal-head">
          <h2 id="settings-title">إعدادات الذكاء الاصطناعي</h2>
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق">
            <Icon name="x" />
          </button>
        </header>

        <div className="modal-body">
          <div className="field-label">المزوّد</div>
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
                {!preset.baseUrlEditable && <small className="hint">جاهز تلقائياً لـ {preset.name}</small>}
              </label>

              <label className="field" htmlFor="set-key">
                <span>مفتاح الـ API {serverKeys[active] && <em className="hint">(اختياري — فيه مفتاح على السيرفر)</em>}</span>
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
                    {showKey ? "إخفاء" : "إظهار"}
                  </button>
                </div>
              </label>

              <div className="field">
                <span>الموديل</span>
                <div className="input-row">
                  <select id="set-model" dir="ltr" value={cfg.model} onChange={(e) => setCfg({ model: e.target.value })}>
                    <option value="">{preset.defaultModel ? `الافتراضي (${preset.defaultModel})` : "— اختار موديل —"}</option>
                    {modelList.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <button className="btn sm" type="button" onClick={refresh} disabled={loading || (!cfg.apiKey && !serverKeys[active])}>
                    <Icon name="refresh" className={loading ? "spin" : ""} /> تحديث
                  </button>
                </div>
                {msg && <small className={msg.ok ? "ok-text" : "err-text"}>{msg.text}</small>}
                {!cfg.models.length && !msg && <small className="hint">حط المفتاح ودوس «تحديث» عشان تجيب كل الموديلات المتاحة لحسابك.</small>}
              </div>
              <label className="field" htmlFor="set-model-custom">
                <span>أو اكتب اسم الموديل يدوياً</span>
                <input id="set-model-custom" dir="ltr" value={cfg.model} placeholder={preset.defaultModel || "model-id"} onChange={(e) => setCfg({ model: e.target.value })} />
              </label>
            </div>
          )}

          <label className="check" htmlFor="set-remember">
            <input id="set-remember" type="checkbox" checked={s.remember} onChange={(e) => setS({ ...s, remember: e.target.checked })} />
            <span>تذكّر الإعدادات والمفتاح على الجهاز ده (بيتخزن في المتصفح بس)</span>
          </label>
          <p className="hint">المفتاح بيتبعت لسيرفر الموقع وقت الطلب فقط، ومش بيتسجل أو يتخزن على السيرفر.</p>
        </div>

        <footer className="modal-foot">
          <button className="btn ghost" onClick={onClose}>
            إلغاء
          </button>
          <button className="btn primary" onClick={() => onSave(s)}>
            <Icon name="check" /> حفظ
          </button>
        </footer>
      </div>
    </div>
  );
}
